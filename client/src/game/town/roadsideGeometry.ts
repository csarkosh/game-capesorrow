/**
 * The highway's roadside furniture drawn (`sim/furniture/slots.ts` is where it stands and what the car meets): one slot of 250 m of the road at a time, a pure function of the world's seed, the slot, a level of
 * detail and the player's units, in the railroad's solid material (`roadsideParts.ts` streams it by the camera's place). It is drawn from the simulation's own table, so a post stands where the car knocks it,
 * a guardrail panel's faces are the faces of the wall the car is held by, and no wall stands that is not drawn.
 *
 * - **A post** is a delineator 1.1 m high at each station on each side, with a reflector on each of its faces along the road: white to the traffic that has it on its right, amber to the other way. The reflectors are
 *   retroreflective (`withRetro`): the shader returns the player's lamp from them, the car's headlights or the torch, toward the eye, so at night they shine in the lamps' line from far down the road and are
 *   as dark as the post under any other light. The far level keeps the reflector's band at the top of its strip. The signs' plates and a marker's numerals are retroreflective sheeting, with a smaller share.
 * - **A chevron** is a yellow plate with a black chevron, double-sided, on the outside of a bend, pointing the way it turns. **A curve sign** is a yellow diamond with the turn's arrow, and a **grade sign** a yellow diamond
 *   with the slope's symbol and its percent in numerals: symbols and numerals only, so no word is added. A **marker** is a green plate with the distance in white numerals (kilometres, or miles for an imperial player), on
 *   the inland post, where the player's units have one (the other units' station stands as a plain post: the car's world does not depend on the player's units).
 * - **The guardrail** is a W-beam on posts: each panel's box is the wall (`FURNITURE_RAIL_FRONT` to `+ FURNITURE_RAIL_DEPTH` across in x, along the chord between the panel's ends, from the ground up), the beam's face on its
 *   front and the posts' backs on its back; its end posts, where it does not meet a bridge's parapet, are terminal posts a car can knock down.
 *
 * Everything a car can knock down is built under `withKnock` (it falls with what stands there); the rail is not. Faces of one kind stand 2 cm or more apart (`depthSeparation.test.ts`'s rule).
 */
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import { elevationAt } from "@csarkosh/engine/sim/terrain";
import { FURNITURE_POST_OFF, FURNITURE_RAIL_DEPTH, FURNITURE_SLOT_STATIONS, FURNITURE_STATION } from "../../sim/town/furnitureTuning.js";
import {
  CHEVRON, CURVE_SIGN, DELINEATOR, GRADE_SIGN, LAND, ON_RAIL, P0, SEA, SLOT_PANELS, SlotTable, gridZ, slotTable, terminalHigh, terminalLow,
} from "../../sim/furniture/slots.js";
import { TERMINAL_BEYOND } from "../../sim/furniture/lookup.js";
import { withMat } from "./materials.js";
import { MeshBuilder, withKnock, withRetro, type MeshArrays, type Rgb, type Vec3 } from "./meshBuilder.js";
import { SIGN_BLACK, SIGN_GREEN, SIGN_WHITE, SIGN_YELLOW } from "./palette.js";
import { textPixels, textRuns } from "./signFont.js";

export type FurnitureLod = 0 | 1;
export type { MeshArrays };

/** The posts' size and the plate's heights, metres. */
const POST_HALF_ALONG = 0.04;
const POST_HALF_ACROSS = 0.07;
const POST_HEIGHT = 1.2;
const SIGN_POST_HALF = 0.04;
const CHEVRON_PLATE = { w: 0.6, h: 0.76, centre: 1.55, top: 2.0 } as const;
const DIAMOND = { half: 0.45, centre: 1.95, top: 2.4 } as const;
const MARKER_PLATE = { w: 0.44, h: 0.36, centre: 1.35, top: 1.6 } as const;
/** The guardrail's beam: its thickness along the wall's depth, its low and high edges over the ground, and a post's spacing, metres. */
const BEAM = { thick: 0.09, lo: 0.5, hi: 0.86 } as const;
const RAIL_POST = { along: 0.1, spacing: 3.125, top: 0.9, below: 0.25 } as const;
/** A face's lettering and symbols stand this far over the plate's face, and the plate's face this far from its middle: 2 cm and more apart. */
const SYMBOL_OFF = 0.035;
const PLATE_OFF = 0.012;

/** The reflectors: brighter than 1, so that the lamp's light reads on them; white and amber. */
const REFLECT_WHITE: Rgb = [1.9, 1.9, 1.8];
const REFLECT_AMBER: Rgb = [2.1, 1.25, 0.08];
const POST_WHITE: Rgb = [0.86, 0.86, 0.82];
const STEEL_POST: Rgb = [0.34, 0.36, 0.38];
const GALVANISED: Rgb = [0.74, 0.76, 0.76];
const SIGN_POST: Rgb = [0.5, 0.5, 0.5];
/**
 * How much of a reflector's return a sign's face gives back to the lamp (`withRetro`): the sheeting of a sign is retroreflective too, but spread over a plate
 * many times a reflector's size, so each part of it returns less. The reflectors themselves give 1.
 */
export const SHEETING = 0.12;
/** Where a post's reflector sits on its faces, metres over the ground at the post. */
const REFLECT_LO = 0.95;
const REFLECT_HI = 1.15;

/** A sign's plane: where its middle is, and the unit vector it faces (toward the traffic that reads it). Its reader's right is (-nz, nx). */
type Plane = { x: number; y: number; z: number; nx: number; nz: number };

function corner(c: Plane, u: number, v: number, off: number): Vec3 {
  return [c.x - c.nz * u + c.nx * off, c.y + v, c.z + c.nx * u + c.nz * off];
}

/** A flat shape on a plane's front (at `off` over the face) and on its back, in one colour each (null for none). */
function shape(m: MeshBuilder, c: Plane, pts: readonly (readonly [number, number])[], front: Rgb | null, back: Rgb | null, off: number): void {
  if (front !== null) m.poly(pts.map(([u, v]) => corner(c, u, v, off)), [c.nx, 0, c.nz], front);
  if (back !== null) m.poly(pts.map(([u, v]) => corner(c, -u, v, -off)).reverse(), [-c.nx, 0, -c.nz], back);
}

/** A rectangle's corners, centred, `w` wide and `h` tall. */
function rect(w: number, h: number): [number, number][] {
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
}

/** Numerals on a plate's face and its back: `pixel` metres a pixel, the first row's top at `top` over the plate's middle, centred across. */
function numerals(m: MeshBuilder, c: Plane, text: string, pixel: number, top: number, colour: Rgb, left = 0): void {
  const width = textPixels(text) * pixel;
  for (const run of textRuns(text)) {
    const u0 = run.c0 * pixel - width / 2 + left;
    const u1 = run.c1 * pixel - width / 2 + left;
    const v0 = top - run.r0 * pixel;
    const v1 = top - run.r1 * pixel;
    shape(m, c, [[u0, v1], [u1, v1], [u1, v0], [u0, v0]], colour, colour, SYMBOL_OFF);
  }
}

/** The tangent of the road at a station: a unit vector (tx, tz) with tz positive, from the table's centre line a station each side. */
function tangentAt(t: SlotTable, e: number): [number, number] {
  const dx = (t.cx[(e + 1) * 4 + 16] as number) - (t.cx[(e - 1) * 4 + 16] as number);
  const len = Math.sqrt(dx * dx + 4 * FURNITURE_STATION * FURNITURE_STATION);
  return [dx / len, (2 * FURNITURE_STATION) / len];
}

/** A post's reflectors: one on each face along the road, `white` toward the traffic it is on the right of. `x`, `z`: the post's middle; (tx, tz): the road's direction; `front`: the face looking toward -T gets the white. */
function reflectors(m: MeshBuilder, x: number, z: number, tx: number, tz: number, y0: number, whiteToSouth: boolean): void {
  const nx = tz;
  const nz = -tx;
  const off = POST_HALF_ALONG + 0.025;
  const w = 0.055;
  const pair = (s: number, colour: Rgb): void => {
    // The face looking along s * T.
    const cx = x + s * tx * off;
    const cz = z + s * tz * off;
    const lo = y0 + REFLECT_LO;
    const hi = y0 + REFLECT_HI;
    withRetro(1, () => m.poly([[cx - nx * w, lo, cz - nz * w], [cx + nx * w, lo, cz + nz * w], [cx + nx * w, hi, cz + nz * w], [cx - nx * w, hi, cz - nz * w]], [s * tx, 0, s * tz], colour));
  };
  pair(-1, whiteToSouth ? REFLECT_WHITE : REFLECT_AMBER);
  pair(1, whiteToSouth ? REFLECT_AMBER : REFLECT_WHITE);
}

/** A delineator post and its reflectors. */
function delineator(m: MeshBuilder, x: number, z: number, y0: number, tx: number, tz: number, whiteToSouth: boolean, lod: FurnitureLod): void {
  if (lod === 1) {
    // Far: one strip, both faces looking along the road, its reflector's band (the top of the strip, from the reflector's foot) the one the lamp lights.
    const nx = tz * POST_HALF_ACROSS;
    const nz = -tx * POST_HALF_ACROSS;
    const strip = (ya: number, yb: number, front: Rgb, back: Rgb): void => {
      m.poly([[x - nx, ya, z - nz], [x + nx, ya, z + nz], [x + nx, yb, z + nz], [x - nx, yb, z - nz]], [-tx, 0, -tz], front);
      m.poly([[x + nx, ya, z + nz], [x - nx, ya, z - nz], [x - nx, yb, z - nz], [x + nx, yb, z + nz]], [tx, 0, tz], back);
    };
    const white = whiteToSouth ? REFLECT_WHITE : REFLECT_AMBER;
    const amber = whiteToSouth ? REFLECT_AMBER : REFLECT_WHITE;
    strip(y0, y0 + REFLECT_LO, white, amber);
    withRetro(1, () => strip(y0 + REFLECT_LO, y0 + POST_HEIGHT, white, amber));
    return;
  }
  m.box(x, z, y0 - 0.05, tx, tz, POST_HALF_ALONG, POST_HALF_ACROSS, POST_HEIGHT + 0.05, POST_WHITE, POST_WHITE, true, null);
  reflectors(m, x, z, tx, tz, y0, whiteToSouth);
}

/** A sign's post: a steel round post to the plate's top. */
function signPost(m: MeshBuilder, x: number, z: number, y0: number, top: number, lod: FurnitureLod): void {
  withMat("steel", () => m.cylinder(x, z, y0 - 0.1, SIGN_POST_HALF, top - y0 + 0.1, lod === 0 ? 6 : 4, SIGN_POST, SIGN_POST));
}

/** The chevron's two arms, pointing +u. */
const ARMS: readonly (readonly (readonly [number, number])[])[] = [
  [[-0.18, 0.3], [-0.02, 0.3], [0.18, 0], [0.02, 0]],
  [[0.02, 0], [0.18, 0], [-0.02, -0.3], [-0.18, -0.3]],
];

/** A chevron plate at a station's outer post, pointing toward `turn` (+1 toward +x). Two plates back to back, each facing the traffic that reads it. */
function chevron(m: MeshBuilder, x: number, z: number, y0: number, tx: number, tz: number, turn: number, lod: FurnitureLod): void {
  signPost(m, x, z, y0, y0 + CHEVRON_PLATE.top, lod);
  // Faces toward -T are read by northbound traffic: its right is (tz, -tx)'s x, positive.
  const c: Plane = { x, y: y0 + CHEVRON_PLATE.centre, z, nx: -tx, nz: -tz };
  withMat("painted", () => withRetro(SHEETING, () => shape(m, c, rect(CHEVRON_PLATE.w, CHEVRON_PLATE.h), SIGN_YELLOW, SIGN_YELLOW, PLATE_OFF)));
  if (lod === 1) return;
  // On the front the reader's right is toward +x (tz > 0), on the back toward -x: the arms point `turn` in the world on both.
  const s = turn;
  withMat("painted", () => {
    for (const arm of ARMS) shape(m, c, arm.map(([u, v]) => [u * s, v] as const), SIGN_BLACK, SIGN_BLACK, SYMBOL_OFF);
  });
}

/** A diamond (a rotated square) of half diagonal `DIAMOND.half`. */
function diamond(): [number, number][] {
  const h = DIAMOND.half;
  return [[0, -h], [h, 0], [0, h], [-h, 0]];
}

/** A curve sign: the diamond with a bent arrow (a stem, then the way it turns), `turn` +1 toward +x. */
function curveSign(m: MeshBuilder, x: number, z: number, y0: number, tx: number, tz: number, turn: number, lod: FurnitureLod): void {
  signPost(m, x, z, y0, y0 + DIAMOND.top, lod);
  const c: Plane = { x, y: y0 + DIAMOND.centre, z, nx: -tx, nz: -tz };
  withMat("painted", () => withRetro(SHEETING, () => shape(m, c, diamond(), SIGN_YELLOW, SIGN_YELLOW, PLATE_OFF)));
  if (lod === 1) return;
  const s = turn;
  withMat("painted", () => {
    const black = SIGN_BLACK;
    // The stem, the bend and the head.
    shape(m, c, [[-0.03, -0.24], [0.03, -0.24], [0.03, 0.0], [-0.03, 0.0]].map(([u, v]) => [u as number, v as number] as const), black, black, SYMBOL_OFF);
    shape(m, c, [[-0.03, 0.0], [0.03, 0.0], [s * 0.2 + 0.03, 0.14], [s * 0.2 - 0.03, 0.14]].map(([u, v]) => [u as number, v as number] as const), black, black, SYMBOL_OFF);
    shape(m, c, [[s * 0.2 - 0.09, 0.1], [s * 0.2 + 0.09, 0.1], [s * 0.2, 0.2]].map(([u, v]) => [u as number, v as number] as const), black, black, SYMBOL_OFF);
  });
}

/** A grade sign: the diamond with a slope's triangle (falling toward the descent) and the percent in numerals and the percent sign. */
function gradeSign(m: MeshBuilder, x: number, z: number, y0: number, tx: number, tz: number, percent: number, lod: FurnitureLod): void {
  signPost(m, x, z, y0, y0 + DIAMOND.top, lod);
  const c: Plane = { x, y: y0 + DIAMOND.centre, z, nx: -tx, nz: -tz };
  withMat("painted", () => withRetro(SHEETING, () => shape(m, c, diamond(), SIGN_YELLOW, SIGN_YELLOW, PLATE_OFF)));
  if (lod === 1) return;
  withMat("painted", () => {
    shape(m, c, [[-0.2, 0.2], [0.2, 0.02], [-0.2, 0.02]], SIGN_BLACK, SIGN_BLACK, SYMBOL_OFF);
    const text = String(percent);
    const pixel = 0.024;
    const width = textPixels(text) * pixel;
    numerals(m, c, text, pixel, -0.05, SIGN_BLACK, -0.06);
    // The percent sign: two squares and a slash, to the right of the numerals.
    const u = width / 2 - 0.06 + 0.05;
    const q = 0.026;
    const top = -0.05;
    const bar = (u0: number, v0: number, u1: number, v1: number): readonly (readonly [number, number])[] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    shape(m, c, bar(u, top - 3 * q, u + q, top - 4 * q), SIGN_BLACK, SIGN_BLACK, SYMBOL_OFF);
    shape(m, c, bar(u + 3 * q, top - 7 * q, u + 4 * q, top - 8 * q), SIGN_BLACK, SIGN_BLACK, SYMBOL_OFF);
    shape(m, c, [[u + 3.4 * q, top - 3.2 * q], [u + 4.2 * q, top - 3.2 * q], [u + 0.6 * q, top - 8 * q], [u - 0.2 * q, top - 8 * q]], SIGN_BLACK, SIGN_BLACK, SYMBOL_OFF);
  });
}

/** A marker: a green plate on a post, its distance in white numerals on both faces. */
function marker(m: MeshBuilder, x: number, z: number, y0: number, tx: number, tz: number, distance: number, lod: FurnitureLod): void {
  withMat("steel", () => m.cylinder(x, z, y0 - 0.1, SIGN_POST_HALF, MARKER_PLATE.top - y0 + y0 + 0.1, lod === 0 ? 6 : 4, SIGN_POST, SIGN_POST));
  const c: Plane = { x, y: y0 + MARKER_PLATE.centre, z, nx: -tx, nz: -tz };
  withMat("painted", () => withRetro(SHEETING, () => shape(m, c, rect(MARKER_PLATE.w, MARKER_PLATE.h), SIGN_GREEN, SIGN_GREEN, PLATE_OFF)));
  if (lod === 1) return;
  const text = String(distance);
  const pixel = Math.min(0.03, (MARKER_PLATE.w - 0.06) / textPixels(text));
  withMat("painted", () => withRetro(SHEETING, () => numerals(m, c, text, pixel, (7 * pixel) / 2, SIGN_WHITE)));
}

/** A reflector on a guardrail's post top, at a station: the post line continues over a guardrail. */
function railTab(m: MeshBuilder, x: number, z: number, y: number, tx: number, tz: number, whiteToSouth: boolean): void {
  withMat("steel", () => m.box(x, z, y, tx, tz, 0.03, 0.05, 0.14, STEEL_POST, STEEL_POST, true, null));
  const nx = tz;
  const nz = -tx;
  const off = 0.03 + 0.025;
  const w = 0.04;
  const pair = (s: number, colour: Rgb): void => {
    const cx = x + s * tx * off;
    const cz = z + s * tz * off;
    withRetro(1, () => m.poly([[cx - nx * w, y + 0.03, cz - nz * w], [cx + nx * w, y + 0.03, cz + nz * w], [cx + nx * w, y + 0.12, cz + nz * w], [cx - nx * w, y + 0.12, cz - nz * w]], [s * tx, 0, s * tz], colour));
  };
  pair(-1, whiteToSouth ? REFLECT_WHITE : REFLECT_AMBER);
  pair(1, whiteToSouth ? REFLECT_AMBER : REFLECT_WHITE);
}

/** The distance a marker reads at station z (metres of z): kilometres, or 1.6 km miles. */
export function markerDistance(z: number, imperial: boolean, mile: number, km: number): number {
  return Math.round(Math.abs(z) / (imperial ? mile : km));
}

/** The guardrail's panel `i` of a side, drawn: the beam, and at the level of detail the posts. */
function railPanel(m: MeshBuilder, t: SlotTable, side: number, i: number, ground: (x: number, z: number) => number, lod: FurnitureLod): void {
  const xa = (t.xa[side] as Float64Array)[i] as number;
  const za = (t.za[side] as Float64Array)[i] as number;
  const xb = (t.xb[side] as Float64Array)[i] as number;
  const zb = (t.zb[side] as Float64Array)[i] as number;
  const dx = xb - xa;
  const dz = zb - za;
  const len = Math.sqrt(dx * dx + dz * dz);
  const ux = dx / len;
  const uz = dz / len;
  // The wall's across axis (uz, -ux) points toward -x for a road running +z: the sea side's road-facing side is +x of the wall, the land side's -x.
  const toRoad = side === SEA ? 1 : -1;
  // The wall's road-facing face and the depth behind it, by the wall's normal toward the road: (toRoad*|..|): the unit normal in the plane.
  let nx = uz;
  let nz = -ux;
  if (nx * toRoad < 0) {
    nx = -nx;
    nz = -nz;
  }
  const half = FURNITURE_RAIL_DEPTH / 2;
  const centre = (u: number, v: number): [number, number] => [xa + ux * u + nx * v, za + uz * u + nz * v];
  const ya = ground(xa, za);
  const yb = ground(xb, zb);
  const yAt = (u: number): number => ya + ((yb - ya) * u) / len;
  const col = (u: number, v: number, y: number): Vec3 => {
    const [x, z] = centre(u, v);
    return [x, y, z];
  };
  // The beam: its front on the wall's road-facing face (v = +half, the normal `n` points toward the road), its back `thick` behind.
  const vf = half;
  const vb = half - BEAM.thick;
  m.poly([col(0, vf, ya + BEAM.lo), col(len, vf, yb + BEAM.lo), col(len, vf, yb + BEAM.hi), col(0, vf, ya + BEAM.hi)], [nx, 0, nz], GALVANISED);
  m.poly([col(0, vf, ya + BEAM.hi), col(len, vf, yb + BEAM.hi), col(len, vb, yb + BEAM.hi), col(0, vb, ya + BEAM.hi)], [0, 1, 0], GALVANISED);
  m.poly([col(0, vb, ya + BEAM.hi), col(len, vb, yb + BEAM.hi), col(len, vb, yb + BEAM.lo), col(0, vb, ya + BEAM.lo)], [-nx, 0, -nz], GALVANISED);
  if (lod === 1) return;
  const n = Math.max(1, Math.round(len / RAIL_POST.spacing));
  // The posts stand behind the beam, from its back to the wall's back face.
  withMat("steel", () => {
    for (let k = 0; k < n; k++) {
      const u = (len * (k + 0.5)) / n;
      const [cx, cz] = centre(u, (vb - half) / 2);
      m.box(cx, cz, yAt(u) - RAIL_POST.below, ux, uz, RAIL_POST.along / 2, (vb + half) / 2, RAIL_POST.top + RAIL_POST.below, STEEL_POST, STEEL_POST, true, null);
    }
  });
}

/** A terminal post at a guardrail's free end: a sign post's knock, a post a little taller than the beam. */
function terminal(m: MeshBuilder, x: number, z: number, y0: number, ux: number, uz: number): void {
  withMat("steel", () => m.box(x, z, y0 - 0.1, ux, uz, 0.06, 0.1, 1.0, STEEL_POST, STEEL_POST, true, null));
}

/**
 * One slot's furniture at a level of detail, in slices (the scheduler's discipline: a slice of the work, then a yield). `imperial`: whether the player's markers are miles. Null where the slot has nothing.
 */
export function* furnitureSlices(seed: number, slot: number, lod: FurnitureLod, imperial: boolean): Slices<{ solid: MeshArrays | null }> {
  const t = slotTable(seed, slot);
  const m = new MeshBuilder();
  const ground = (x: number, z: number): number => elevationAt(seed, x, z);
  // ---- Stations.
  for (let e = 0; e < FURNITURE_SLOT_STATIONS; e++) {
    const land = t.land[e] as number;
    const sea = t.sea[e] as number;
    if (land === 0 && sea === 0) continue;
    const z = gridZ(slot, e * 4);
    const k = slot * FURNITURE_SLOT_STATIONS + e;
    const [tx, tz] = tangentAt(t, e);
    const cx = t.cx[e * 4 + 16] as number;
    for (let s = 0; s < 2; s++) {
      const w = (s === 0 ? land : sea) as number;
      if (w === 0) continue;
      const x = cx + (s === 0 ? FURNITURE_POST_OFF : -FURNITURE_POST_OFF);
      const y0 = ground(x, z);
      const info = (s === 0 ? t.landInfo : t.seaInfo)[e] as number;
      // The inland post is on the right of northbound traffic (white to the south side), the sea post of southbound (white toward the north).
      const whiteToSouth = s === 0;
      if (w === ON_RAIL) {
        const side = s === 0 ? LAND : SEA;
        const sgn = side === SEA ? -1 : 1;
        const rx = cx + sgn * (FURNITURE_POST_OFF + (6.85 + FURNITURE_RAIL_DEPTH / 2 - FURNITURE_POST_OFF));
        if (lod === 0) railTab(m, rx, z, ground(rx, z) + 0.86, tx, tz, whiteToSouth);
        continue;
      }
      withKnock(() => {
        if (w === DELINEATOR) {
          const bit = imperial ? 2 : 1;
          if (s === 0 && ((t.marker[e] as number) & bit) !== 0) marker(m, x, z, y0, tx, tz, markerDistance(k * FURNITURE_STATION, imperial, 1600, 1000), lod);
          else delineator(m, x, z, y0, tx, tz, whiteToSouth, lod);
        } else if (w === CHEVRON) chevron(m, x, z, y0, tx, tz, info, lod);
        else if (w === CURVE_SIGN) curveSign(m, x, z, y0, tx, tz, info, lod);
        else if (w === GRADE_SIGN) gradeSign(m, x, z, y0, tx, tz, info, lod);
      });
    }
    if (sliceDue()) yield;
  }
  // ---- The guardrail.
  for (let side = 0; side < 2; side++) {
    for (let p = 0; p < SLOT_PANELS; p++) {
      const i = p + P0;
      const fl = (t.flags[side] as Uint8Array)[i] as number;
      if (fl === 0) continue;
      railPanel(m, t, side, i, ground, lod);
      const xa = (t.xa[side] as Float64Array)[i] as number;
      const za = (t.za[side] as Float64Array)[i] as number;
      const xb = (t.xb[side] as Float64Array)[i] as number;
      const zb = (t.zb[side] as Float64Array)[i] as number;
      const len = Math.sqrt((xb - xa) * (xb - xa) + (zb - za) * (zb - za));
      const ux = (xb - xa) / len;
      const uz = (zb - za) / len;
      if (terminalLow(t, side, i, fl)) {
        const x = xa - ux * TERMINAL_BEYOND;
        const z = za - uz * TERMINAL_BEYOND;
        withKnock(() => terminal(m, x, z, ground(x, z), ux, uz));
      }
      if (terminalHigh(t, side, i, fl)) {
        const x = xb + ux * TERMINAL_BEYOND;
        const z = zb + uz * TERMINAL_BEYOND;
        withKnock(() => terminal(m, x, z, ground(x, z), ux, uz));
      }
    }
    if (sliceDue()) yield;
  }
  return { solid: m.vertices > 0 ? m.take() : null };
}

/** One slot's arrays, built at once. */
export function furnitureArrays(seed: number, slot: number, lod: FurnitureLod, imperial: boolean): { solid: MeshArrays | null } {
  const it = furnitureSlices(seed, slot, lod, imperial);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}
