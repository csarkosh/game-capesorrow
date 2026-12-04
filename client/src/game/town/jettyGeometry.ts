/**
 * A jetty at a river's mouth drawn: the rubble mound the simulation has as ground (`sim/town/jettyDeck.ts`), its concrete cap and the harbour's light on its tip. A pure function of a jetty's box (the plan's record in
 * the world's coordinates), the terrain and a level of detail, as the bridge's drawing is (`bridgeGeometry.ts`); it is not in the town's batches and `jettyParts.ts` streams it by the camera's place.
 *
 * - **The mound** is one height grid over the footprint from the root to past the tip: the profile the ground is (`JETTIES.SLOPE` across for a metre of rise, flat across the cap), laid down to the profile's own
 *   foot, a dozen metres under the sea, where the sea floor's depth hides the rest. The armour stone's side is the stone layer, with the grid's rows roughened by up to a third of a metre *under* the profile (so a
 *   walker's feet are never over the stone), and boulders sunk into it where it stands out of the water, their tops at most `BOULDER_OVER` over the profile.
 * - **The cap** is the concrete layer's board-marked pour, in slabs of `SLAB` metres with their own tone and wear, at exactly the cap's height, the width of the ground's flat; with a low kerb stone along its
 *   seaward end.
 * - **The light** (the plan's: a red one on the south line and a green one on the north) is a lattice tower of four legs on a concrete plinth with three bays of bracing, a gallery with a rail, and a lantern whose glass
 *   glows in its hue from dusk to dawn by the lamp's own night code (`props/lamps.ts`, `lampCode`; the glow of a street lamp's lens), under a conical roof. A tower and its plinth are held by `constrainJetty`.
 *
 * Nothing here decides where anything stands. Budget: both jetties at most 40,000 vertices at the near level, 8,000 at the far one (`jettyGeometry.test.ts`).
 */
import type { Slices } from "@csarkosh/engine/game/syncJobs";
import { sliceDue } from "@csarkosh/engine/game/syncJobs";
import { PLINTH_HALF, PLINTH_HEIGHT, type JettyBox } from "../../sim/town/jettyDeck.js";
import { JETTIES } from "../../sim/town/port/estuary/jetties.js";
import { LENS_GLOW, lampCode } from "./props/lamps.js";
import { standing } from "./props/propShade.js";
import type { TownGround } from "./townTypes.js";
import { withMat } from "./materials.js";
import { MeshBuilder, hash01, scaled, type MeshArrays, type Rgb, type Vec3 } from "./meshBuilder.js";
import { QUAY_CONCRETE, STEEL } from "./palette.js";

export type JettyLod = 0 | 1;

/** The rows of the mound along the line, metres, at each level (the across columns are `COLS`). */
export const MOUND_ROW: Readonly<Record<JettyLod, number>> = { 0: 3, 1: 12 };
/** A cap slab's length, how far the roughening goes down, and how far a boulder may stand over the profile, metres. */
export const SLAB = 6;
export const ROUGH = 0.32;
export const BOULDER_OVER = 0.22;
/** The boulders: one for about this many square metres of the mound's side that stands higher than `BOULDER_FLOOR` (a metre under the sea), at the near level only. */
export const BOULDER_AREA = 4.5;
export const BOULDER_FLOOR = -1.2;

const STONE: Rgb = [0.4, 0.39, 0.37];
const CAP: Rgb = [0.52, 0.51, 0.48];
const PAINT: Rgb = [0.74, 0.74, 0.7];
const STEEL_PAINT: Rgb = scaled(STEEL, 0.9);
const HOUSE_ROOF: Rgb = [0.16, 0.16, 0.17];
const HUE: Readonly<Record<"red" | "green", Rgb>> = { red: [0.95, 0.08, 0.06], green: [0.08, 0.85, 0.3] };

/** What the drawing is made from: one jetty's box, the terrain it stands in and the seed's lamp code. */
export type JettyWorld = {
  readonly seed: number;
  readonly jetty: JettyBox;
  /** The terrain's height at a world point (the sea floor and the beach). */
  terrain(x: number, z: number): number;
};

export function jettyWorld(seed: number, jetty: JettyBox, terrain: (x: number, z: number) => number): JettyWorld {
  return { seed, jetty, terrain };
}

/** The profile of the mound over a point, as the ground has it (`jettyDeck.ts`), written here for the drawing's grid. */
function profileAt(b: JettyBox, x: number, z: number): number {
  const across = Math.abs(z - b.z) - b.half;
  const along = b.x0 - x;
  const d = Math.max(0, across, along);
  return b.top - d / JETTIES.SLOPE;
}

/** A block of the light's tower: a prism with open sides (a lattice member). */
function member(m: MeshBuilder, p: Vec3, q: Vec3, r: number, colour: Rgb): void {
  withMat("steel", () => m.prism(p, q, r, 4, colour, colour));
}

export function* jettySlices(w: JettyWorld, lod: JettyLod): Slices<MeshArrays | null> {
  const b = w.jetty;
  const m = new MeshBuilder();
  const row = MOUND_ROW[lod];
  const slope = JETTIES.SLOPE;

  // ---- The mound: a height grid from the root's end (the land covers it there) to the profile's foot past the tip.
  const xEnd = b.x1 + 2;
  const xFoot = b.x0 - (b.reach - b.half);
  // Rows from the root's end to the cap's tip end (`x0`) in steps of `row` or less, then on to the foot: the cap's rows end exactly at the tip.
  const xs: number[] = [];
  const nCap = Math.max(1, Math.ceil((xEnd - b.x0) / row));
  for (let i = 0; i < nCap; i++) xs.push(xEnd - ((xEnd - b.x0) * i) / nCap);
  const nTip = Math.max(1, Math.ceil((b.x0 - xFoot) / row));
  for (let i = 0; i <= nTip; i++) xs.push(b.x0 - ((b.x0 - xFoot) * i) / nTip);
  // The columns across: the cap's edges, then the slope in steps of `colStep`, to the foot (where the profile reaches `FOOT`).
  const colStep = lod === 0 ? 2.2 : 6;
  const slopeLen = b.reach - b.half;
  const nc = Math.max(2, Math.ceil(slopeLen / colStep));
  const us: number[] = [];
  for (let j = nc; j >= 1; j--) us.push(-(b.half + (slopeLen * j) / nc));
  us.push(-b.half, b.half);
  for (let j = 1; j <= nc; j++) us.push(b.half + (slopeLen * j) / nc);
  const heightOf = (x: number, u: number): number => {
    const y = profileAt(b, x, b.z + u);
    // Rough on the side (never over the profile): none on the cap's flat and its first metre, a third of a metre by the third.
    const edge = Math.max(0, Math.abs(u) - b.half, b.x0 - x);
    const k = Math.min(1, Math.max(0, (edge - 0.6) / 2.4));
    return y - k * ROUGH * hash01(Math.floor(x * 7.31) * 131 + Math.floor(u * 5.17), 9);
  };
  const rows: Vec3[][] = [];
  for (const x of xs) rows.push(us.map((u): Vec3 => [x, heightOf(x, u), b.z + u]));
  // The cap's strip is laid below with its own pour; the grid's own quads over it are left out, the sides and the tip's fall kept.
  m.grid(rows, [(b.x0 + b.x1) / 2, b.top - 6, b.z], {
    colour: (i, j) => scaled(STONE, 0.82 + 0.3 * hash01(i * 97 + j * 13, 3)),
    mat: "stone",
  }, (i, j) => j === nc && (xs[i + 1] ?? -Infinity) >= b.x0 - 1e-9);
  if (sliceDue()) yield;

  // ---- The cap: slabs from the tip's end to the root's, the flat the walker walks.
  withMat("formed", () => {
    const total = b.x1 + 2 - b.x0;
    const n = Math.max(1, Math.round(total / SLAB));
    for (let k = 0; k < n; k++) {
      const xa = b.x0 + (total * k) / n;
      const xb = b.x0 + (total * (k + 1)) / n;
      const tone = 0.9 + 0.2 * hash01(k, 21);
      const c = scaled(CAP, tone);
      m.poly([[xa, b.top, b.z - b.half], [xa, b.top, b.z + b.half], [xb, b.top, b.z + b.half], [xb, b.top, b.z - b.half]], [0, 1, 0], c, { mat: "formed", wear: 0.18 + 0.2 * hash01(k, 22), wearKind: hash01(k, 23) < 0.5 ? "algae" : "grime" });
    }
  });
  if (sliceDue()) yield;

  // ---- The boulders: irregular stones sunk into the side where it stands out of the water.
  if (lod === 0) {
    withMat("stone", () => {
      const len = xEnd - b.x0;
      const sideLen = (b.top - BOULDER_FLOOR) * slope;
      const area = (len + 2 * sideLen) * sideLen * 2;
      const n = Math.floor(area / BOULDER_AREA);
      for (let k = 0; k < n; k++) {
        const along = hash01(k, 31);
        const across = hash01(k, 32);
        const sideSel = hash01(k, 33) < 0.5 ? -1 : 1;
        // Mostly along the sides; one in eight at the tip.
        let x: number;
        let u: number;
        if (hash01(k, 34) < 0.125) {
          x = b.x0 - across * sideLen;
          u = (along * 2 - 1) * (b.half + sideLen * (1 - across));
        } else {
          x = b.x0 + along * len;
          u = sideSel * (b.half + 0.35 + across * sideLen);
        }
        const py = profileAt(b, x, b.z + u);
        if (py < BOULDER_FLOOR) continue;
        const r = 0.5 + 0.55 * hash01(k, 35);
        const top = py + BOULDER_OVER * hash01(k, 36);
        const base = top - r * 1.15;
        const c = scaled(STONE, 0.75 + 0.45 * hash01(k, 37));
        // A stone: a squat octahedron with its six corners drawn out by a hash.
        const px = x;
        const pz = b.z + u;
        const wob = (n2: number): number => 0.75 + 0.5 * hash01(k, 40 + n2);
        const cs: Vec3[] = [
          [px + r * wob(0), top - r * 0.55, pz],
          [px - r * wob(1), top - r * 0.55, pz + r * 0.1],
          [px, top - r * 0.55, pz + r * wob(2)],
          [px + r * 0.1, top - r * 0.55, pz - r * wob(3)],
        ];
        const apex: Vec3 = [px + r * 0.08, top, pz - r * 0.05];
        const foot: Vec3 = [px, base, pz];
        // Sorted around: +x, +z, -x, -z.
        const ring: Vec3[] = [cs[0] as Vec3, cs[2] as Vec3, cs[1] as Vec3, cs[3] as Vec3];
        for (let t = 0; t < 4; t++) {
          const a = ring[t] as Vec3;
          const e = ring[(t + 1) % 4] as Vec3;
          const mx = (a[0] + e[0]) / 2 - px;
          const mz = (a[2] + e[2]) / 2 - pz;
          m.poly([a, e, apex], [mx, 0.9, mz], c);
          m.poly([e, a, foot], [mx, -0.4, mz], scaled(c, 0.6));
        }
      }
    });
  }
  if (sliceDue()) yield;

  // ---- The light on the tip.
  const lx = b.lightX;
  const lz = b.z;
  const y0 = b.top;
  const hueCol = HUE[b.hue];
  // The plinth stands in the soft dark at its foot, as the town's poles and lamp posts do (`props/propShade.ts`): on the cap, a level the drawing knows (this part has no sheet of its own, so the dark rides in the plinth's own corners).
  const capGround = { anchor: { x: 0, z: 0 }, heightAt: () => y0, deckAt: () => -Infinity } as unknown as TownGround;
  standing(capGround, m, lx, lz, 1, 0, y0, { half: [PLINTH_HALF, PLINTH_HALF], round: 0.05, height: PLINTH_HEIGHT + 0.6, dark: 0.9, reach: 0.7 }, () => withMat("concrete", () => m.box(lx, lz, y0, 1, 0, PLINTH_HALF, PLINTH_HALF, PLINTH_HEIGHT, scaled(QUAY_CONCRETE, 1.05), scaled(QUAY_CONCRETE, 1.12))));
  const yb = y0 + PLINTH_HEIGHT;
  const H = JETTIES.LIGHT_HEIGHT - 2.4;
  const half0 = 0.95;
  const half1 = 0.42;
  const legAt = (sx: number, sz: number, t: number): Vec3 => {
    const h = half0 + (half1 - half0) * t;
    return [lx + sx * h, yb + H * t, lz + sz * h];
  };
  const corners: readonly (readonly [number, number])[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [sx, sz] of corners) member(m, legAt(sx, sz, 0), legAt(sx, sz, 1), 0.075, PAINT);
  const BAYS = lod === 0 ? 3 : 1;
  for (let k = 0; k <= BAYS; k++) {
    const t = k / BAYS;
    for (let c = 0; c < 4; c++) {
      const a = corners[c] as readonly [number, number];
      const e = corners[(c + 1) % 4] as readonly [number, number];
      member(m, legAt(a[0], a[1], t), legAt(e[0], e[1], t), 0.05, k === BAYS ? scaled(hueCol, 0.8) : PAINT);
    }
  }
  if (lod === 0) {
    for (let k = 0; k < BAYS; k++) {
      for (let c = 0; c < 4; c++) {
        const a = corners[c] as readonly [number, number];
        const e = corners[(c + 1) % 4] as readonly [number, number];
        const flip = k % 2 === 0;
        member(m, legAt(a[0], a[1], k / BAYS + (flip ? 0 : 1 / BAYS)), legAt(e[0], e[1], k / BAYS + (flip ? 1 / BAYS : 0)), 0.03, STEEL_PAINT);
      }
    }
  }
  const yg = yb + H;
  // The gallery: a deck, four posts and a rail round it.
  withMat("steel", () => m.box(lx, lz, yg, 1, 0, 0.78, 0.78, 0.1, STEEL_PAINT, scaled(STEEL_PAINT, 1.2), true, scaled(STEEL_PAINT, 0.6)));
  if (lod === 0) {
    for (const [sx, sz] of corners) member(m, [lx + sx * 0.74, yg + 0.1, lz + sz * 0.74], [lx + sx * 0.74, yg + 1.0, lz + sz * 0.74], 0.03, PAINT);
    for (let c = 0; c < 4; c++) {
      const a = corners[c] as readonly [number, number];
      const e = corners[(c + 1) % 4] as readonly [number, number];
      member(m, [lx + a[0] * 0.74, yg + 0.95, lz + a[1] * 0.74], [lx + e[0] * 0.74, yg + 0.95, lz + e[1] * 0.74], 0.025, PAINT);
    }
  }
  // The lantern: a house of glass whose lens glows in its hue by the lamp's night code, with a roof and a finial.
  const code = lampCode(b.seed);
  const yl = yg + 0.1;
  withMat("painted", () => {
    m.cylinder(lx, lz, yl, 0.42, 0.14, 8, HOUSE_ROOF, HOUSE_ROOF);
    m.withHours(code, () => m.withGlow(LENS_GLOW, () => m.cylinder(lx, lz, yl + 0.14, 0.34, 0.9, 8, hueCol, hueCol)));
    m.cylinder(lx, lz, yl + 1.04, 0.5, 0.45, 8, HOUSE_ROOF, HOUSE_ROOF, 0.04);
    m.prism([lx, yl + 1.49, lz], [lx, yl + 1.85, lz], 0.025, 4, HOUSE_ROOF, HOUSE_ROOF);
  });
  if (sliceDue()) yield;
  return m.vertices > 0 ? m.finish() : null;
}

/** The drawing's arrays, built at once. */
export function jettyArrays(w: JettyWorld, lod: JettyLod): MeshArrays | null {
  const it = jettySlices(w, lod);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}
