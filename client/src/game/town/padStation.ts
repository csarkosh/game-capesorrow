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
import { heldTable } from "../../sim/roadside/lookup.js";
import { padsOf, padX, tangentOf, type PadStation } from "../../sim/roadside/pad.js";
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
import { withMat } from "./materials.js";
import { CURB, PLANTER, SIGN_WHITE, WALK_CONCRETE, YARD_ASPHALT } from "./palette.js";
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
const STEEL: Rgb = [0.34, 0.36, 0.38];
const STEEL_DARK: Rgb = [0.16, 0.17, 0.19];
const ROOF_TOP: Rgb = [0.3, 0.3, 0.32];
const CANOPY_COLOURS: readonly Rgb[] = [[0.75, 0.75, 0.72], [0.5, 0.1, 0.1], [0.15, 0.3, 0.2], [0.14, 0.24, 0.42]];
const BIN_GREEN: Rgb = [0.1, 0.2, 0.13];
const PANEL_WHITE: Rgb = [0.88, 0.94, 1];
const SIGN_INK: Rgb = [0.07, 0.09, 0.15];
const BAND_COLOURS: readonly Rgb[] = [[0.08, 0.5, 0.2], [0.85, 0.66, 0.06], [0.7, 0.1, 0.08]];
const DEAD_FACE: Rgb = [0.34, 0.33, 0.3];

/** The metres from the pad's ground to the canopy's underside and the sign's box, and the sign's size. */
const CANOPY_UNDER = 4.4;
/** How far under the canopy's underside its lamps hang (over the ground at its middle: its panels are 3 cm under the slab), and the height of a lamp post's lens over the ground, metres. */
export const CANOPY_LAMP_DROP = CANOPY_UNDER - 0.2;
export const LAMP_LENS_HEIGHT = 6.88;
const CANOPY_THICK = 0.55;
const SIGN_BOX = { low: 6.4, high: 3.5, half: 1.5, thick: 0.15 } as const;
const PANEL_HALF_ALONG = 0.9;
const PUMP = { halfAlong: 0.4, halfAcross: 0.28, height: 1.5, island: 0.2 } as const;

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
function standBox(m: MeshBuilder, t: StopTable, b: { u: number; z: number; hz: number; hu: number }, y0: number, height: number, side: Rgb, top: Rgb, ground: (x: number, z: number) => number): void {
  const x = padX(t, b.u, b.z);
  const tan = tangentOf(t, b.z);
  m.box(x, b.z, ground(x, b.z) + y0, tan[0], tan[1], b.hz, b.hu, height, side, top);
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

/** An island with its pumps (3 on a large station's, 2 on a small's), capped and dark where the station is shut; none where it is dead. */
function islands(m: MeshBuilder, t: StopTable, st: PadStation, lod: StationLod, panelCode: number, ground: (x: number, z: number) => number): void {
  const colour = CANOPY_COLOURS[Math.floor(h01(t.hash[st.stop] as number, 0xca) * CANOPY_COLOURS.length)] as Rgb;
  withMat("concrete", () => {
    for (const isle of st.islands) standBox(m, t, isle, -0.05, PUMP.island + 0.05, [0.5, 0.5, 0.48], WALK_CONCRETE, ground);
  });
  if (st.state === STATE_LONG_DEAD) return;
  const lit = st.state === STATE_OPEN_ROUND_THE_CLOCK;
  for (const pump of st.pumps) {
    const x = padX(t, pump.u, pump.z);
    const tan = tangentOf(t, pump.z);
    const y = ground(x, pump.z) + PUMP.island;
    withMat("painted", () => {
      m.box(x, pump.z, y, tan[0], tan[1], PUMP.halfAlong, PUMP.halfAcross, PUMP.height, lit ? colour : [colour[0] * 0.6, colour[1] * 0.6, colour[2] * 0.6], [0.2, 0.2, 0.22]);
      // The cap over the nozzles and a bag over a capped one.
      if (lod === 0) m.box(x, pump.z, y + PUMP.height, tan[0], tan[1], PUMP.halfAlong + 0.04, PUMP.halfAcross + 0.04, 0.1, STEEL_DARK, STEEL_DARK);
    });
    if (lod === 0) {
      // The display, on each face the lanes see (the pump's two faces across the island).
      for (const side of [-1, 1]) {
        const c: Plane = { x, y: y + 1.15, z: pump.z, nx: side * -tan[1], nz: side * tan[0] };
        const pts: [number, number][] = [[-0.26, -0.16], [0.26, -0.16], [0.26, 0.16], [-0.26, 0.16]];
        const code = hoursNightCode("always", t.hash[st.stop] as number, 40);
        if (lit) m.withHours(code, () => m.withGlow(1.6, () => m.poly(pts.map(([u, v]) => corner(c, u, v, PUMP.halfAcross + 0.04)), [c.nx, 0, c.nz], [0.35, 0.8, 0.5])));
        else m.poly(pts.map(([u, v]) => corner(c, u, v, PUMP.halfAcross + 0.04)), [c.nx, 0, c.nz], [0.06, 0.07, 0.08]);
      }
    }
  }
}

/**
 * The canopy over the islands: its roof slab on a column at each end of each island, its underside's lit panels (by the station's night code, lit only while it is open round the clock). A dead station's has lost the
 * far half of its roof and its panels.
 */
function canopy(m: MeshBuilder, t: StopTable, st: PadStation, lod: StationLod, ground: (x: number, z: number) => number): void {
  const c = st.canopy;
  const hash = t.hash[st.stop] as number;
  const colour = CANOPY_COLOURS[Math.floor(h01(hash, 0xca) * CANOPY_COLOURS.length)] as Rgb;
  const dead = st.state === STATE_LONG_DEAD;
  const z0 = c.z0;
  const z1 = dead ? (c.z0 + c.z1) / 2 : c.z1;
  const mid = { u: (c.u0 + c.u1) / 2, z: (z0 + z1) / 2, hz: (z1 - z0) / 2, hu: (c.u1 - c.u0) / 2 };
  const yMid = ground(padX(t, mid.u, mid.z), mid.z);
  // The roof is a level slab at the height over the ground at the canopy's middle (the pad is level across and along the grade): its sides are the colour, its top dark.
  withMat("painted", () => standBox(m, t, mid, CANOPY_UNDER, CANOPY_THICK, dead ? [colour[0] * 0.55, colour[1] * 0.55, colour[2] * 0.55] : colour, ROOF_TOP, (x, z) => (void x, void z, yMid)));
  withMat("steel", () => {
    for (const isle of st.islands) {
      for (const sg of [-1, 1]) {
        const z = isle.z + sg * (isle.hz - 0.45);
        if (dead && z > z1) continue;
        const x = padX(t, isle.u, z);
        const tan = tangentOf(t, z);
        const y = ground(x, z);
        // (The column runs down into the island, its foot 35 cm under the ground: its bottom is nowhere near the island's.)
        m.box(x, z, y - 0.35, tan[0], tan[1], 0.2, 0.2, CANOPY_UNDER + 0.37, STEEL, STEEL);
      }
    }
  });
  if (lod === 1 || dead) return;
  const lit = st.state === STATE_OPEN_ROUND_THE_CLOCK;
  const half = c.u1 - c.u0;
  st.panels.forEach((p, k) => {
    const x = padX(t, p.u, p.z);
    const tan = tangentOf(t, p.z);
    const y = yMid + CANOPY_UNDER - 0.03;
    const ux = tan[0];
    const uz = tan[1];
    const vx = uz;
    const vz = -ux;
    const hd = half / 2 - 0.4;
    const pts: Vec3[] = [
      [x - ux * PANEL_HALF_ALONG - vx * hd, y, p.z - uz * PANEL_HALF_ALONG - vz * hd],
      [x + ux * PANEL_HALF_ALONG - vx * hd, y, p.z + uz * PANEL_HALF_ALONG - vz * hd],
      [x + ux * PANEL_HALF_ALONG + vx * hd, y, p.z + uz * PANEL_HALF_ALONG + vz * hd],
      [x - ux * PANEL_HALF_ALONG + vx * hd, y, p.z - uz * PANEL_HALF_ALONG + vz * hd],
    ];
    withMat("painted", () => {
      if (lit) m.withHours(hoursNightCode("always", hash, k), () => m.withGlow(1.15, () => m.poly(pts, [0, -1, 0], PANEL_WHITE)));
      else m.poly(pts, [0, -1, 0], [0.5, 0.5, 0.48]);
    });
  });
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
  withMat("steel", () => m.cylinder(x, s.z, y - 0.1, 0.2, SIGN_BOX.low + 0.2, lod === 0 ? 8 : 5, STEEL, STEEL_DARK));
  const body: Rgb = dead ? DEAD_FACE : lit ? SIGN_WHITE : [0.7, 0.7, 0.68];
  const draw = (): void => withMat("painted", () => m.box(x, s.z, y + SIGN_BOX.low, tan[0], tan[1], SIGN_BOX.thick, SIGN_BOX.half, SIGN_BOX.high, body, body, true, STEEL_DARK));
  if (lit) m.withHours(hoursNightCode("always", hash, 50), () => m.withGlow(0.9, draw));
  else draw();
  if (dead || lod === 1) return;
  const yc = y + SIGN_BOX.low + SIGN_BOX.high / 2;
  const off = SIGN_BOX.thick + 0.03;
  for (const side of [-1, 1]) {
    const c: Plane = { x, y: yc, z: s.z, nx: side * tan[0], nz: side * tan[1] };
    withMat("painted", () => {
      const pixel = Math.min(0.09, 2.7 / textPixels(st.name));
      const nameW = textPixels(st.name) * pixel;
      lettering(m, c, st.name, -nameW / 2, 1.5, pixel, SIGN_INK, off);
      st.prices.forEach((price, k) => {
        const top = 0.75 - k * 0.78;
        shape(m, c, [[-1.3, top - 0.6], [-0.85, top - 0.6], [-0.85, top], [-1.3, top]], BAND_COLOURS[k] as Rgb, off);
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
    withMat("steel", () => {
      m.cylinder(x, p.z, y - 0.1, LAMP_HALF, 7.1, lod === 0 ? 6 : 4, STEEL, STEEL_DARK);
      m.box(x, p.z, y + 7.0, tan[0], tan[1], 0.45, 0.16, 0.18, STEEL_DARK, STEEL);
    });
    if (lod === 1 || dead) return;
    const lens: Vec3[] = [[x - tan[0] * 0.38, y + LAMP_LENS_HEIGHT + 0.09, p.z - tan[1] * 0.38], [x + tan[0] * 0.38, y + 6.99, p.z + tan[1] * 0.38], [x + tan[0] * 0.38 + tan[1] * 0.1, y + 6.99, p.z + tan[1] * 0.38 - tan[0] * 0.1], [x - tan[0] * 0.38 + tan[1] * 0.1, y + 6.99, p.z - tan[1] * 0.38 - tan[0] * 0.1]];
    if (lit) m.withHours(hoursNightCode("always", hash, 60 + k), () => m.withGlow(LENS_GLOW, () => m.poly(lens, [0, -1, 0], LAMP_COLOUR.sodium)));
  });
  for (const c of st.cans) {
    const x = padX(t, c.u, c.z);
    withKnock(() => withMat("steel", () => m.cylinder(x, c.z, ground(x, c.z) - 0.05, 0.28, 0.95, lod === 0 ? 8 : 4, BIN_GREEN, BIN_GREEN)));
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
export function* stationSlices(seed: number, stop: number, lod: StationLod, low: boolean): Slices<{ flat: MeshArrays | null; solid: MeshArrays | null }> {
  const t = heldTable(seed);
  const st = t === null ? undefined : padsOf(seed).stations.find((q) => q.stop === stop);
  if (t === null || st === undefined) return { flat: null, solid: null };
  return yield* stationSlicesOf(seed, t, st, lod, low);
}

/** `stationSlices` for a station given as a record: the station of the table's stop, or the same with another state (a test's). */
export function* stationSlicesOf(seed: number, t: StopTable, st: PadStation, lod: StationLod, low: boolean): Slices<{ flat: MeshArrays | null; solid: MeshArrays | null }> {
  const stop = st.stop;
  const ground = (x: number, z: number): number => elevationSampleAt(seed, x, z).h;
  const flat = new MeshBuilder();
  const surf = new Surface(flatGround(seed, ground), () => flat);
  for (const m of st.mouths) surf.pave(apronQuadAt(t, stop, m), GRAVEL_LIFT, YARD_ASPHALT, ASPHALT_OVER);
  for (const piece of lotPiecesAt(t, stop, st.mouths)) surf.pave(piece, GRAVEL_LIFT, YARD_ASPHALT, ASPHALT_OVER);
  for (const piece of planterPieces(t, st)) surf.pave(piece, GRAVEL_LIFT, PLANTER, { dirt: 0.3 });
  if (sliceDue()) yield;
  const solid = new MeshBuilder();
  curb(solid, t, st, lod, ground);
  islands(solid, t, st, lod, 0, ground);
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
export function stationArrays(seed: number, stop: number, lod: StationLod, low = false): { flat: MeshArrays | null; solid: MeshArrays | null } {
  return drain(stationSlices(seed, stop, lod, low));
}

/** One station of a record's arrays, built at once (a test's: the same station in another state). */
export function stationArraysOf(seed: number, st: PadStation, lod: StationLod, low = false): { flat: MeshArrays | null; solid: MeshArrays | null } {
  const t = heldTable(seed);
  if (t === null) return { flat: null, solid: null };
  return drain(stationSlicesOf(seed, t, st, lod, low));
}

function drain(it: Slices<{ flat: MeshArrays | null; solid: MeshArrays | null }>): { flat: MeshArrays | null; solid: MeshArrays | null } {
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}
