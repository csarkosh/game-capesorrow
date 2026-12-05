/**
 * A gas station drawn (`sim/roadside/station.ts` is where its things stand and what the car meets): one stop at a time, a pure function of the world's seed, the stop and a level of detail.
 *
 * - **The store** is the town's own building, drawn by the town's builders (`buildingGeometry`: the shell and its flat roof, the fascia, the door, the windows cut as openings onto the lit room behind them, the room's
 *   furnishings and lights) on a plan of one building (`stationGround`): the records of the station (`stationRecords`) in place of the town's. The town's builders keep what they have laid in a few module-level records
 *   while a build runs; the store is built in one synchronous call on records of its own (`withTownScratchAside`), so it never reads, adds to or clears the town's, and keeps nothing. No board or lettering is laid on the
 *   store (the unit has no sign): a stop has no atlas of its own to paint, and the station's name is the pole sign's, drawn as geometry. The town's own canopy is not laid either (the store's lot is 3 m deep in front of it,
 *   under what `gasStation` of `buildingParts.ts` asks): the station's canopy is a free-standing one over the islands (`canopy`, below).
 *
 * Faces of one kind stand 2 cm or more apart (`depthSeparation.test.ts`'s rule). Built from the world's own ground (the engine's, with the pad in it), nothing of it kept once the arrays are made.
 */
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { padsOfWindow, padX, tangentOf, type PadStation } from "../../sim/roadside/pad.js";
import { homeWindow, type StopWindow } from "../../sim/roadside/windows.js";
import { h01, STATE_LONG_DEAD, STATE_OPEN_ROUND_THE_CLOCK, type StationLayout } from "../../sim/roadside/station.js";
import { APRON_LOT_HALF, APRON_ROAD_HALF, APRON_ROAD_U, CURB_HALF, CURB_U, LAMP_HALF, LOT_INSET } from "../../sim/roadside/tunables.js";
import { stationRecords, STATION_IDS, type StationRecords } from "../../sim/roadside/stationUse.js";
import { COMPASS } from "../../sim/town/bearings.js";
import type { Building, BuildingUse, TownPlan } from "../../sim/town/types.js";
import type { StopTable } from "../../sim/roadside/stops.js";
import { buildingGeometry } from "./buildingGeometry.js";
import { MeshBuilder, withKnock, type MeshArrays, type Rgb, type Vec3 } from "./meshBuilder.js";
import { withTownScratchAside } from "./padScratch.js";
import { heightMemo } from "./townGeometry.js";
import { GRAVEL_LIFT, apronQuadAt, corner, lotPiecesAt, shape, type Plane } from "./padGeometry.js";
import { hoursNightCode } from "./fixtures.js";
import { ALWAYS_CODE, hoursCode } from "./hours.js";
import { withMat } from "./materials.js";
import { CURB, GRAVEL, SIGN_WHITE, WALK_CONCRETE, YARD_ASPHALT } from "./palette.js";
import { LAMP_COLOUR, LENS_GLOW } from "./props/lamps.js";
import { textPixels, textRuns } from "./signFont.js";
import { Surface, type P2 } from "./surface.js";
import type { BuildingExtras, Detail, SignAtlasLike, TownGround } from "./townTypes.js";

/** A building that is not one (a pier, which every neighbour search skips) and its use, which stand in the plan's arrays at every id but the station's, so that the arrays are dense and indexed by id as the town's are. */
const NO_BUILDING: Building = { id: -1, lot: -1, centre: { x: 0, z: 0 }, halfAlong: 0, halfAcross: 0, bearing: COMPASS, storeys: 0, height: 0, roof: "flat", kind: "pier", era: 1900, material: "wood", state: "ruin", front: null };
const NO_USE: BuildingUse = { building: -1, street: "", frame: null, units: [], stair: null, upper: [], signs: [], windows: [], door: null };

/** The plan of one building: the station's store at its own id, and what the town's builders read of a plan besides (no street, no rail, no landmark). */
export function stationPlan(seed: number, rec: StationRecords): TownPlan {
  const id = rec.building.id;
  if (id < 0 || id >= STATION_IDS) throw new Error(`a station's building id ${id} is outside 0 to ${STATION_IDS - 1}`);
  const buildings: Building[] = new Array<Building>(id).fill(NO_BUILDING);
  buildings.push(rec.building);
  const uses: BuildingUse[] = new Array<BuildingUse>(id).fill(NO_USE);
  uses.push(rec.use);
  return {
    version: 0, kind: "port", seed, name: "", lots: [rec.lot], buildings, uses, streets: [], landmarks: [], blocks: [], edges: [], yards: [], gaps: [], junctions: [], ends: [], roads: [], woods: [], downtown: [], downtownEdge: [], outskirts: [], plats: [], seams: [],
    props: { vehicles: [], parks: [], trailers: [], poles: [], drops: [], fences: [], bins: [], mailboxes: [], gear: [], furniture: [], litter: [], solids: [] },
    rail: { drives: [], crossings: [] },
  } as unknown as TownPlan;
}

/** The ground the store is built on: the world's, and the plan of one building (the plan's frame is the world's: its anchor is 0). */
export function stationGround(seed: number, plan: TownPlan): TownGround {
  const heightAt = heightMemo((x, z) => elevationSampleAt(seed, x, z).h).at;
  return { seed, plan, anchor: { x: 0, z: 0 }, heightAt, roadX: (z: number): number => roadCenterX(seed, z), deckAt: () => -Infinity, rails: [] };
}

/** An atlas that places nothing (the store has no sign), and the sinks the store's glass and signs are laid in: nowhere. */
const NO_ATLAS: SignAtlasLike = { place: () => null };

/**
 * The store of a station laid into `out` at a level of detail, in one synchronous call on records of its own. The windows are openings onto the lit room (a stop has no glass layer).
 */
export function storeInto(out: MeshBuilder, seed: number, t: StopTable, st: StationLayout, detail: Detail): void {
  const rec = stationRecords(seed, t, st.stop, st);
  const g = stationGround(seed, stationPlan(seed, rec));
  withTownScratchAside(() => {
    const scrap = new MeshBuilder();
    const extras: BuildingExtras = { glass: () => scrap, sign: () => scrap, atlas: NO_ATLAS };
    buildingGeometry(g, rec.building, null, () => out, detail, extras);
  });
}

/** The store alone as arrays, at once. Null where the builders lay nothing. */
export function storeArrays(seed: number, t: StopTable, st: StationLayout, detail: Detail): MeshArrays | null {
  const out = new MeshBuilder();
  storeInto(out, seed, t, st, detail);
  return out.vertices > 0 ? out.take() : null;
}

export type StationLod = 0 | 1;

/** What a station's flat ground is laid on: the world's own heights (the plan is none: a flat layer reads no plan). */
function flatGround(seed: number, ground: (x: number, z: number) => number): TownGround {
  return { seed, plan: {} as TownPlan, anchor: { x: 0, z: 0 }, heightAt: ground, roadX: (z: number): number => roadCenterX(seed, z), deckAt: () => -Infinity, rails: [] };
}

const ASPHALT_OVER = { tint: [1.08, 1.06, 1.04] as Rgb, dirt: 0.2, wear: 0.18 };
/** Painted steel, plain (the town's own gas station canopy columns are `[0.7, 0.7, 0.68]`, `buildingParts.ts`): the columns, the sign's post and the lamp posts are in the smooth paint's material, not the rust layer's. */
const COLUMN: Rgb = [0.7, 0.7, 0.68];
const COLUMN_DEAD: Rgb = [0.5, 0.42, 0.37];
const POST_GALV: Rgb = [0.62, 0.64, 0.64];
const LAMP_POST: Rgb = [0.3, 0.32, 0.34];
const STEEL_DARK: Rgb = [0.16, 0.17, 0.19];
const SOFFIT: Rgb = [0.78, 0.78, 0.76];
const RUST_FASCIA: Rgb = [0.38, 0.21, 0.11];
const PUMP_PANEL: Rgb = [0.88, 0.88, 0.84];
const HOSE: Rgb = [0.05, 0.05, 0.06];
const NOZZLE: Rgb = [0.3, 0.3, 0.32];
const ROOF_TOP: Rgb = [0.3, 0.3, 0.32];
const CANOPY_COLOURS: readonly Rgb[] = [[0.75, 0.75, 0.72], [0.5, 0.1, 0.1], [0.15, 0.3, 0.2], [0.14, 0.24, 0.42]];
const BIN_GREEN: Rgb = [0.1, 0.2, 0.13];
const PANEL_WHITE: Rgb = [0.88, 0.94, 1];
const PANEL_DULL: Rgb = [0.8, 0.82, 0.84];
const SIGN_INK: Rgb = [0.07, 0.09, 0.15];
const BAND_COLOURS: readonly Rgb[] = [[0.08, 0.5, 0.2], [0.85, 0.66, 0.06], [0.7, 0.1, 0.08]];
const DEAD_FACE: Rgb = [0.34, 0.33, 0.3];

/** The metres from the pad's ground to the canopy's underside and the sign's box, and the sign's size. */
const CANOPY_UNDER = 4.4;
/** How far under the canopy's underside its lamps hang (over the ground at its middle: its panels are 3 cm under the slab), and the height of a lamp post's lens over the ground, metres. */
export const CANOPY_LAMP_DROP = CANOPY_UNDER - 0.2;
export const LAMP_LENS_HEIGHT = 6.88;
/** The canopy's deck is 22 cm thick over the soffit; its fascia is 55 cm deep, hangs 10 cm under the soffit and is 10 cm thick, round the deck's four edges. */
const DECK_THICK = 0.22;
const FASCIA_DEEP = 0.55;
const FASCIA_DROP = 0.1;
const FASCIA_THICK = 0.1;
/** The panels' glow: below 1, so that by day a panel is its own pale colour and is lit only at night by its code (a glow of 1 and over is a lens, dull by day). The name on the fascia glows less. */
const PANEL_GLOW = 0.9;
/**
 * An open station's soffit glows by day only: the town's own hours code for 6 to 18 (163), a glow of 0.2, clearly under the panels'. Full from ten past six to ten to six, half at 6:00 and 18:00 (the sun's
 * own dawn and dusk are 5:52 and 18:08), a ramp of ten minutes either side (`FADE_HOURS`); at night it is a plain unlit face.
 */
const SOFFIT_GLOW = 0.2;
const SOFFIT_DAY_CODE = hoursCode({ open: 6, close: 18 });
const FASCIA_NAME_GLOW = 0.6;
const SIGN_THICK = 0.15;
const SIGN_HALF = 1.5;
const PANEL_HALF_ALONG = 0.9;
const PUMP = { halfAlong: 0.4, halfAcross: 0.28, body: 0.9, panel: 0.5, cap: 0.1, island: 0.2 } as const;

/** The planter between the mouths: the strips of the frontage between the curb and the lot, cut at each mouth's apron. */
function planterPieces(t: StopTable, st: PadStation): P2[][] {
  const near = t.near[st.stop] as number;
  const u0 = CURB_U_OUT;
  const u1 = near + LOT_INSET;
  const half = (u: number): number => APRON_ROAD_HALF + ((APRON_LOT_HALF - APRON_ROAD_HALF) * (u - APRON_ROAD_U)) / (u1 - APRON_ROAD_U);
  const zLo = st.zc - (t.length[st.stop] as number) / 2 + 0.5;
  const zHi = st.zc + (t.length[st.stop] as number) / 2 - 0.5;
  const out: P2[][] = [];
  const edge = (m: number | null, side: 1 | -1, u: number): number => (m === null ? (side > 0 ? zHi : zLo) : m + side * half(u));
  const stretch = (a: number | null, b: number | null): void => {
    const za0 = a === null ? zLo : edge(a, 1, u0);
    const za1 = a === null ? zLo : edge(a, 1, u1);
    const zb0 = b === null ? zHi : edge(b, -1, u0);
    const zb1 = b === null ? zHi : edge(b, -1, u1);
    if (zb0 - za0 < 0.4 || zb1 - za1 < 0.4) return;
    out.push([[padX(t, u0, za0), za0], [padX(t, u1, za1), za1], [padX(t, u1, zb1), zb1], [padX(t, u0, zb0), zb0]]);
  };
  let prev: number | null = null;
  for (const m of st.mouths) {
    stretch(prev, m);
    prev = m;
  }
  stretch(prev, null);
  return out;
}

/** Where the planter starts across: the curb's far face. */
const CURB_U_OUT = CURB_U + CURB_HALF;

/** A box of the road's frame laid upright on the ground: from `y0` over the ground at its middle, `height` tall, along the road at its own z. */
function standBox(m: MeshBuilder, t: StopTable, b: { u: number; z: number; hz: number; hu: number }, y0: number, height: number, side: Rgb, top: Rgb, ground: (x: number, z: number) => number, bottom?: Rgb): void {
  const x = padX(t, b.u, b.z);
  const tan = tangentOf(t, b.z);
  m.box(x, b.z, ground(x, b.z) + y0, tan[0], tan[1], b.hz, b.hu, height, side, top, true, bottom);
}

/** The curb: a low box along each run, in panels of at most 4 m, as the walls the car is held by are. */
function curb(m: MeshBuilder, t: StopTable, st: PadStation, lod: StationLod, ground: (x: number, z: number) => number): void {
  withMat("concrete", () => {
    for (const run of st.curb) {
      const n = lod === 1 ? 1 : Math.max(1, Math.ceil((run.z1 - run.z0) / 4));
      for (let k = 0; k < n; k++) {
        const za = run.z0 + ((run.z1 - run.z0) * k) / n;
        const zb = run.z0 + ((run.z1 - run.z0) * (k + 1)) / n;
        // Each panel lies on the ground at its own ends: its bottom is the lower of them, 8 cm under, and it is 20 cm over the higher.
        const x0 = padX(t, run.u, za);
        const x1 = padX(t, run.u, zb);
        const g0 = ground(x0, za);
        const g1 = ground(x1, zb);
        const tan = tangentOf(t, (za + zb) / 2);
        m.box((x0 + x1) / 2, (za + zb) / 2, Math.min(g0, g1) - 0.08, tan[0], tan[1], (zb - za) / 2 + 0.02, CURB_HALF, Math.abs(g1 - g0) + 0.28, CURB, WALK_CONCRETE);
      }
    }
  });
}

/**
 * An island with its pumps (3 on a large station's, 2 on a small's). A pump is a body in the brand's colour (darker where the station is shut) under a light panel, a dark cap, the display on each face the lanes see, and on each
 * of those faces a hose hanging and a nozzle holstered, as thin boxes (near level only); the far level a box. None where the station is dead.
 */
function islands(m: MeshBuilder, t: StopTable, st: PadStation, lod: StationLod, ground: (x: number, z: number) => number): void {
  const colour = CANOPY_COLOURS[Math.floor(h01(t.hash[st.stop] as number, 0xca) * CANOPY_COLOURS.length)] as Rgb;
  withMat("concrete", () => {
    for (const isle of st.islands) standBox(m, t, isle, -0.05, PUMP.island + 0.05, [0.5, 0.5, 0.48], WALK_CONCRETE, ground);
  });
  if (st.state === STATE_LONG_DEAD) return;
  const lit = st.state === STATE_OPEN_ROUND_THE_CLOCK;
  const body: Rgb = lit ? colour : [colour[0] * 0.6, colour[1] * 0.6, colour[2] * 0.6];
  const code = hoursNightCode("always", t.hash[st.stop] as number, 40);
  for (const pump of st.pumps) {
    const x = padX(t, pump.u, pump.z);
    const tan = tangentOf(t, pump.z);
    const y = ground(x, pump.z) + PUMP.island;
    withMat("painted", () => {
      if (lod === 1) {
        m.box(x, pump.z, y, tan[0], tan[1], PUMP.halfAlong, PUMP.halfAcross, PUMP.body + PUMP.panel + PUMP.cap, body, STEEL_DARK);
        return;
      }
      m.box(x, pump.z, y, tan[0], tan[1], PUMP.halfAlong, PUMP.halfAcross, PUMP.body, body, body);
      m.box(x, pump.z, y + PUMP.body, tan[0], tan[1], PUMP.halfAlong - 0.04, PUMP.halfAcross - 0.02, PUMP.panel, PUMP_PANEL, PUMP_PANEL);
      m.box(x, pump.z, y + PUMP.body + PUMP.panel, tan[0], tan[1], PUMP.halfAlong + 0.02, PUMP.halfAcross + 0.02, PUMP.cap, STEEL_DARK, STEEL_DARK);
    });
    if (lod === 1) continue;
    // On each face: the display on the panel, a hose down the body's face beside it and a nozzle in its holster on the panel's other side. (Each stands clear of the face it is on by 2 cm or more.)
    for (const side of [-1, 1]) {
      const across: readonly [number, number] = [-side * tan[1], side * tan[0]];
      const c: Plane = { x, y: y + 1.15, z: pump.z, nx: side * -tan[1], nz: side * tan[0] };
      const pts: [number, number][] = [[-0.2, -0.16], [0.2, -0.16], [0.2, 0.16], [-0.2, 0.16]];
      const face = (u: number, v: number): Vec3 => corner(c, u, v, PUMP.halfAcross + 0.04);
      if (lit) m.withHours(code, () => m.withGlow(1.6, () => m.poly(pts.map(([u, v]) => face(u, v)), [c.nx, 0, c.nz], [0.35, 0.8, 0.5])));
      else m.poly(pts.map(([u, v]) => face(u, v)), [c.nx, 0, c.nz], [0.06, 0.07, 0.08]);
      withMat("rubber", () => {
        const hx = x + across[0] * (PUMP.halfAcross + 0.04) + tan[0] * 0.27;
        const hz = pump.z + across[1] * (PUMP.halfAcross + 0.04) + tan[1] * 0.27;
        m.box(hx, hz, y + 0.35, tan[0], tan[1], 0.02, 0.02, 0.75, HOSE, HOSE);
      });
      withMat("painted", () => {
        const nx = x + across[0] * (PUMP.halfAcross + 0.05) - tan[0] * 0.3;
        const nz = pump.z + across[1] * (PUMP.halfAcross + 0.05) - tan[1] * 0.3;
        m.box(nx, nz, y + 0.95, tan[0], tan[1], 0.045, 0.045, 0.22, NOZZLE, NOZZLE);
      });
    }
  }
}

/**
 * The canopy over the islands: its deck over a light painted soffit, a fascia round the four edges (the colour of the brand), a column at each end of each island, and on the soffit the light panels (a pale face by day, glowing by
 * the station's night code while it is open round the clock). On the road's side of the fascia stands the station's name, in letters. A shut station's panels stay unlit; a dead one's columns all stand, its deck has lost panels
 * (every other one is left) and a share of its fascia (the rest rusted), and carries no name. The far level is the deck as one slab, the columns and nothing more.
 */
function canopy(m: MeshBuilder, t: StopTable, st: PadStation, lod: StationLod, ground: (x: number, z: number) => number): void {
  const c = st.canopy;
  const hash = t.hash[st.stop] as number;
  const colour = CANOPY_COLOURS[Math.floor(h01(hash, 0xca) * CANOPY_COLOURS.length)] as Rgb;
  const dead = st.state === STATE_LONG_DEAD;
  const lit = st.state === STATE_OPEN_ROUND_THE_CLOCK;
  const midU = (c.u0 + c.u1) / 2;
  const midZ = (c.z0 + c.z1) / 2;
  const hz = (c.z1 - c.z0) / 2;
  const hu = (c.u1 - c.u0) / 2;
  const yMid = ground(padX(t, midU, midZ), midZ);
  // The canopy is built in its own frame (a along the road, b across it toward the inland side, from its middle) so that the deck, the boards, the panels and the name are one set of parallel faces: the road's lean
  // would otherwise turn a board that stands at the edge of a deck by metres' worth of centimetres off the deck's own edge.
  const tan = tangentOf(t, midZ);
  const cx = padX(t, midU, midZ);
  const at = (a: number, b: number): [number, number] => [cx + tan[0] * a + tan[1] * b, midZ + tan[1] * a - tan[0] * b];
  const frameBox = (a: number, b: number, ha: number, hb: number, y0: number, height: number, side: Rgb, top: Rgb, bottom?: Rgb | null): void => {
    const [x, z] = at(a, b);
    m.box(x, z, yMid + y0, tan[0], tan[1], ha, hb, height, side, top, true, bottom);
  };
  const fascia: Rgb = dead ? RUST_FASCIA : colour;
  // An open station's soffit is its own lit face: a small glow by day only (the day code), so a light painted ceiling by day and a plain unlit face by night (well under the panels' glow; below a lens's 1, so it keeps its own colour).
  const litSoffit = (ha: number, hb: number): void => {
    const y = yMid + CANOPY_UNDER;
    const corner = (da: number, db: number): Vec3 => {
      const [x, z] = at(da, db);
      return [x, y, z];
    };
    const pts: Vec3[] = [corner(-ha, -hb), corner(ha, -hb), corner(ha, hb), corner(-ha, hb)];
    withMat("painted", () => m.withHours(SOFFIT_DAY_CODE, () => m.withGlow(SOFFIT_GLOW, () => m.poly(pts, [0, -1, 0], SOFFIT))));
  };
  if (lod === 1) {
    withMat("painted", () => frameBox(0, 0, hz, hu, CANOPY_UNDER - FASCIA_DROP, FASCIA_DEEP, fascia, ROOF_TOP, lit ? null : SOFFIT));
    if (lit) litSoffit(hz, hu);
  } else {
    // The deck, its soffit light, set back 25 cm from the edges; the fascia as boards in a ring on the canopy's edge.
    const back = 0.25;
    withMat("painted", () => frameBox(0, 0, hz - back, hu - back, CANOPY_UNDER, DECK_THICK, fascia, ROOF_TOP, lit ? null : SOFFIT));
    if (lit) litSoffit(hz - back, hu - back);
    const board = (a: number, b: number, ha: number, hb: number, name: number): void => {
      // A dead canopy has lost some of its boards: two in five by the hash.
      if (dead && h01(hash, 0xd0 + name) < 0.4) return;
      withMat(dead ? "rusty" : "painted", () => frameBox(a, b, ha, hb, CANOPY_UNDER - FASCIA_DROP, FASCIA_DEEP, fascia, fascia));
    };
    const half = FASCIA_THICK / 2;
    // The road's and the far side's boards run between the end boards; the end boards run the canopy's width.
    const parts = dead ? 3 : 1;
    const lo = -hz + FASCIA_THICK;
    const span = 2 * hz - 2 * FASCIA_THICK;
    for (let k = 0; k < parts; k++) {
      const aA = lo + (span * k) / parts;
      const aB = lo + (span * (k + 1)) / parts;
      board((aA + aB) / 2, -hu + half, (aB - aA) / 2, half, k);
      board((aA + aB) / 2, hu - half, (aB - aA) / 2, half, 3 + k);
    }
    const ends = dead ? 2 : 1;
    for (let k = 0; k < ends; k++) {
      const bA = -hu + (2 * hu * k) / ends;
      const bB = -hu + (2 * hu * (k + 1)) / ends;
      board(-hz + half, (bA + bB) / 2, half, (bB - bA) / 2, 6 + k);
      board(hz - half, (bA + bB) / 2, half, (bB - bA) / 2, 8 + k);
    }
  }
  // The columns: painted steel, plain; a dead one's gone to rust.
  withMat(dead ? "rusty" : "painted", () => {
    for (const isle of st.islands) {
      for (const sg of [-1, 1]) {
        const z = isle.z + sg * (isle.hz - 0.45);
        const x = padX(t, isle.u, z);
        const tn = tangentOf(t, z);
        const y = ground(x, z);
        // (The column runs down into the island, its foot 35 cm under the ground: its bottom is nowhere near the island's.)
        m.box(x, z, y - 0.35, tn[0], tn[1], 0.2, 0.2, CANOPY_UNDER + 0.37, dead ? COLUMN_DEAD : COLUMN, dead ? COLUMN_DEAD : COLUMN);
      }
    }
  });
  if (lod === 1) return;
  // The panels on the soffit: pale by day, glowing by night where the station is open; a shut one's stay dull; a dead one has every other.
  const bHalf = hu - 0.4;
  st.panels.forEach((p, k) => {
    if (dead && k % 2 === 1) return;
    const a = p.z - midZ;
    const b = p.u - midU;
    const y = yMid + CANOPY_UNDER - 0.03;
    const corner4 = (da: number, db: number): Vec3 => {
      const [x, z] = at(a + da, b + db);
      return [x, y, z];
    };
    const pts: Vec3[] = [corner4(-PANEL_HALF_ALONG, -bHalf), corner4(PANEL_HALF_ALONG, -bHalf), corner4(PANEL_HALF_ALONG, bHalf), corner4(-PANEL_HALF_ALONG, bHalf)];
    withMat("painted", () => {
      if (lit) m.withHours(ALWAYS_CODE, () => m.withGlow(PANEL_GLOW, () => m.poly(pts, [0, -1, 0], PANEL_WHITE)));
      else m.poly(pts, [0, -1, 0], dead ? [0.55, 0.55, 0.52] : PANEL_DULL);
    });
  });
  if (dead) return;
  // The name, on the fascia's road side: letters 6.5 cm to a pixel, a little over the board, in the ink that reads on its colour. The plane looks to the road (minus b); its right runs along the road, southward for a reader who faces it.
  const [fx, fz] = at(0, -hu);
  const front: Plane = { x: fx, y: yMid + CANOPY_UNDER - FASCIA_DROP + FASCIA_DEEP / 2, z: fz, nx: -tan[1], nz: tan[0] };
  const lum = 0.3 * colour[0] + 0.59 * colour[1] + 0.11 * colour[2];
  const ink: Rgb = lum > 0.45 ? [0.1, 0.1, 0.12] : [0.95, 0.95, 0.92];
  const pixel = Math.min(0.065, (2 * hz - 1) / textPixels(st.name));
  const width = textPixels(st.name) * pixel;
  const draw = (): void => withMat("painted", () => lettering(m, front, st.name, -width / 2, (7 * pixel) / 2, pixel, ink, 0.03));
  if (lit) m.withHours(hoursNightCode("always", hash, 80), () => m.withGlow(FASCIA_NAME_GLOW, draw));
  else draw();
}

/** One word or numeral on a sign's face, `pixel` metres to a lit pixel, its top left at (u0, vTop) of the plane, at `off` over it. */
function lettering(m: MeshBuilder, c: Plane, text: string, u0: number, vTop: number, pixel: number, colour: Rgb, off: number): void {
  for (const r of textRuns(text)) {
    const ua = u0 + r.c0 * pixel;
    const ub = u0 + r.c1 * pixel;
    const va = vTop - r.r1 * pixel;
    const vb = vTop - r.r0 * pixel;
    shape(m, c, [[ua, va], [ub, va], [ub, vb], [ua, vb]], colour, off);
  }
}

/**
 * The pole sign: a post and a box on it, a face each way along the road. The station's name above and three rows of 3-digit prices, each with a band of its grade's colour (green, yellow, red); no word. Lit
 * (the box's own glow by its night code) while the station is open round the clock; shut, the same unlit; dead, a faded blank face on a bent post.
 */
function poleSign(m: MeshBuilder, t: StopTable, st: PadStation, lod: StationLod, ground: (x: number, z: number) => number): void {
  const s = st.sign;
  if (s === null) return;
  const x = padX(t, s.u, s.z);
  const tan = tangentOf(t, s.z);
  const y = ground(x, s.z);
  const hash = t.hash[st.stop] as number;
  const dead = st.state === STATE_LONG_DEAD;
  const lit = st.state === STATE_OPEN_ROUND_THE_CLOCK;
  withMat("painted", () => m.cylinder(x, s.z, y - 0.1, 0.2, s.low + 0.2, lod === 0 ? 8 : 5, POST_GALV, STEEL_DARK));
  const body: Rgb = dead ? DEAD_FACE : lit ? SIGN_WHITE : [0.7, 0.7, 0.68];
  const draw = (): void => withMat("painted", () => m.box(x, s.z, y + s.low, tan[0], tan[1], SIGN_THICK, SIGN_HALF, s.high, body, body, true, STEEL_DARK));
  if (lit) m.withHours(hoursNightCode("always", hash, 50), () => m.withGlow(0.9, draw));
  else draw();
  if (dead || lod === 1) return;
  const yc = y + s.low + s.high / 2;
  const off = SIGN_THICK + 0.03;
  for (const side of [-1, 1]) {
    const c: Plane = { x, y: yc, z: s.z, nx: side * tan[0], nz: side * tan[1] };
    withMat("painted", () => {
      const pixel = Math.min(0.09, 2.7 / textPixels(st.name));
      const nameW = textPixels(st.name) * pixel;
      lettering(m, c, st.name, -nameW / 2, 1.5, pixel, SIGN_INK, off);
      st.prices.forEach((price, k) => {
        const top = 0.75 - k * 0.78;
        // The grade's band glows with the face where the station is open (it is a lit part of the box: not ink).
        const band = (): void => shape(m, c, [[-1.3, top - 0.6], [-0.85, top - 0.6], [-0.85, top], [-1.3, top]], BAND_COLOURS[k] as Rgb, off);
        if (lit) m.withHours(hoursNightCode("always", hash, 50), () => m.withGlow(0.9, band));
        else band();
        lettering(m, c, String(price), -0.6, top, 0.1, SIGN_INK, off);
      });
    });
  }
}

/** The lamp posts: a steel post, a head over it, and the lens under it (sodium, lit by the station's night code while it is open round the clock); a can beside the store, which a car knocks down. */
function posts(m: MeshBuilder, t: StopTable, st: PadStation, lod: StationLod, ground: (x: number, z: number) => number): void {
  const hash = t.hash[st.stop] as number;
  const lit = st.state === STATE_OPEN_ROUND_THE_CLOCK;
  const dead = st.state === STATE_LONG_DEAD;
  st.posts.forEach((p, k) => {
    const x = padX(t, p.u, p.z);
    const y = ground(x, p.z);
    const tan = tangentOf(t, p.z);
    withMat("painted", () => {
      m.cylinder(x, p.z, y - 0.1, LAMP_HALF, 7.1, lod === 0 ? 6 : 4, LAMP_POST, STEEL_DARK);
      m.box(x, p.z, y + 7.0, tan[0], tan[1], 0.45, 0.16, 0.18, STEEL_DARK, LAMP_POST);
    });
    if (lod === 1 || dead) return;
    const lens: Vec3[] = [[x - tan[0] * 0.38, y + LAMP_LENS_HEIGHT + 0.09, p.z - tan[1] * 0.38], [x + tan[0] * 0.38, y + 6.99, p.z + tan[1] * 0.38], [x + tan[0] * 0.38 + tan[1] * 0.1, y + 6.99, p.z + tan[1] * 0.38 - tan[0] * 0.1], [x - tan[0] * 0.38 + tan[1] * 0.1, y + 6.99, p.z - tan[1] * 0.38 - tan[0] * 0.1]];
    if (lit) m.withHours(hoursNightCode("always", hash, 60 + k), () => m.withGlow(LENS_GLOW, () => m.poly(lens, [0, -1, 0], LAMP_COLOUR.sodium)));
  });
  for (const c of st.cans) {
    const x = padX(t, c.u, c.z);
    withKnock(() => withMat("painted", () => m.cylinder(x, c.z, ground(x, c.z) - 0.05, 0.28, 0.95, lod === 0 ? 8 : 4, BIN_GREEN, BIN_GREEN)));
  }
}

/**
 * The store at the far level: a box of the wall's colour, and on its front one band of window (dark glass by day, lit warm from dusk while the station is open round the clock: the near level's windows are openings onto its
 * lit room, which at this distance is a band of light). The band runs the width of the front less a pier at each end.
 */
function storeFar(m: MeshBuilder, t: StopTable, st: PadStation, ground: (x: number, z: number) => number): void {
  const dead = st.state === STATE_LONG_DEAD;
  const wall: Rgb = dead ? [0.3, 0.29, 0.27] : [0.62, 0.6, 0.56];
  withMat("painted", () => standBox(m, t, st.store, -0.3, 3.9, wall, ROOF_TOP, ground));
  if (dead) return;
  const lit = st.state === STATE_OPEN_ROUND_THE_CLOCK;
  // The front wall's middle is the box's centre less its half depth along the box's own across axis (`standBox`: (tz, -tx)), not along x.
  const tan = tangentOf(t, st.store.z);
  const cx = padX(t, st.store.u, st.store.z);
  const x = cx - tan[1] * st.store.hu;
  const z = st.store.z + tan[0] * st.store.hu;
  const c: Plane = { x, y: ground(cx, st.store.z) + 1.7, z, nx: -tan[1], nz: tan[0] };
  const half = st.store.hz - 0.8;
  const pts: [number, number][] = [[-half, -0.75], [half, -0.75], [half, 0.75], [-half, 0.75]];
  const glass = (): void => m.poly(pts.map(([u, v]) => corner(c, u, v, 0.03)), [c.nx, 0, c.nz], lit ? [0.95, 0.78, 0.5] : [0.05, 0.07, 0.1]);
  withMat("painted", () => (lit ? m.withHours(hoursNightCode("always", t.hash[st.stop] as number, 70), () => m.withGlow(0.9, glass)) : glass()));
}

/**
 * One gas station at a level of detail, in slices (the scheduler's discipline: a slice of the work, then a yield). The flat layer is the asphalt of the lot and the aprons and the planter; the standing one the curb, the
 * islands and pumps, the canopy, the pole sign, the posts, and the store (the town's builders at the near level, a box at the far).
 */
export function* stationSlices(seed: number, stop: number, lod: StationLod, low: boolean, win: StopWindow | null = null): Slices<{ flat: MeshArrays | null; solid: MeshArrays | null }> {
  const w = win ?? homeWindow(seed);
  const st = w === null ? undefined : padsOfWindow(w).stations.find((q) => q.stop === stop);
  if (w === null || st === undefined) return { flat: null, solid: null };
  return yield* stationSlicesOf(seed, w.table, st, lod, low);
}

/** `stationSlices` for a station given as a record: the station of the table's stop, or the same with another state (a test's). */
export function* stationSlicesOf(seed: number, t: StopTable, st: PadStation, lod: StationLod, low: boolean): Slices<{ flat: MeshArrays | null; solid: MeshArrays | null }> {
  const stop = st.stop;
  const ground = (x: number, z: number): number => elevationSampleAt(seed, x, z).h;
  const flat = new MeshBuilder();
  const surf = new Surface(flatGround(seed, ground), () => flat);
  for (const m of st.mouths) surf.pave(apronQuadAt(t, stop, m), GRAVEL_LIFT, YARD_ASPHALT, ASPHALT_OVER);
  for (const piece of lotPiecesAt(t, stop, st.mouths)) surf.pave(piece, GRAVEL_LIFT, YARD_ASPHALT, ASPHALT_OVER);
  for (const piece of planterPieces(t, st)) surf.pave(piece, GRAVEL_LIFT, GRAVEL, { tint: [0.95, 0.9, 0.82], dirt: 0.3, wear: 0.12 });
  if (sliceDue()) yield;
  const solid = new MeshBuilder();
  curb(solid, t, st, lod, ground);
  islands(solid, t, st, lod, ground);
  canopy(solid, t, st, lod, ground);
  poleSign(solid, t, st, lod, ground);
  posts(solid, t, st, lod, ground);
  if (sliceDue()) yield;
  if (lod === 0) storeInto(solid, seed, t, st, low ? "low" : "full");
  else storeFar(solid, t, st, ground);
  if (sliceDue()) yield;
  return { flat: flat.vertices > 0 ? flat.take() : null, solid: solid.vertices > 0 ? solid.take() : null };
}

/** One station's arrays, built at once. */
export function stationArrays(seed: number, stop: number, lod: StationLod, low = false, win: StopWindow | null = null): { flat: MeshArrays | null; solid: MeshArrays | null } {
  return drain(stationSlices(seed, stop, lod, low, win));
}

/** One station of a record's arrays, built at once (a test's: the same station in another state). */
export function stationArraysOf(seed: number, st: PadStation, lod: StationLod, low = false, win: StopWindow | null = null): { flat: MeshArrays | null; solid: MeshArrays | null } {
  const w = win ?? homeWindow(seed);
  if (w === null) return { flat: null, solid: null };
  return drain(stationSlicesOf(seed, w.table, st, lod, low));
}

function drain(it: Slices<{ flat: MeshArrays | null; solid: MeshArrays | null }>): { flat: MeshArrays | null; solid: MeshArrays | null } {
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}
