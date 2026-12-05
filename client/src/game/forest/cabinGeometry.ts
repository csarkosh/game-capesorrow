/**
 * A forest cabin drawn (`sim/forest/cabin.ts` is where it stands and what state it is in): one cell's cabin at two levels of detail, a pure function of its plan, in the one standing layer, as `padGeometry.ts` builds a pull-off.
 * Nothing registers it yet.
 *
 * The cabin is built in its own frame (s along the side, f along the front, y up, the centre of the footprint at the plan's centre, turned by the facing's exact `(fx, fz)`), every part touching the next:
 *
 * - **Stands.** Stone piers 0.4 m square, from 0.3 m into the ground to the underside of the deck; a deck 0.12 m thick with a rim joist under it, 5 cm wider than the walls all round, and over the porch where there is one;
 *   plank steps down from the deck's front edge to the ground, as many as the drop needs at 0.2 m a rise (solid blocks that go below the ground, so none floats).
 * - **Walls.** Vertical boards 0.2 m wide, 0.1 m deep, up to the roof's underside (the tops go 2 cm into the roof's slab, so no sky shows); the front and the back are gables. The door (0.85 by 1.95) is centred on the front and the
 *   window (0.9 by 0.9, its sill at 1.0 m) on the side the plan says; each is a true opening with reveals, and what is seen through one is the inside of the room, near black (the room is unlit; a later stage furnishes it).
 *   Boards are varied one by one and wear toward the ground; two or three are missing on the back wall.
 * - **Roof.** Two slopes in a slab 6 cm thick, 0.4 m of overhang at every edge, the ridge sagging by the plan's `sag` at mid-length, a fascia along each eave. The porch is under the same roof, run on over it, on two posts cut to the
 *   slope (the plan's lean-to would have needed a second roof meeting the first at its eave). One slope wears a band of moss on its lower third.
 * - **Left about.** A stovepipe through the roof, leaning; a woodpile against a side wall; a plain chair facing straight out from the front; a barrel under an eave corner. Only where the plan's flags say.
 *
 * No glass material is reachable from this layer, so an unbroken pane is a quad of dark dirty grey; a broken pane is open, with a shard or two at the frame.
 *
 * The far level is the same cabin as boxes: the walls, the deck and its corner piers, the roof, the stovepipe as a four-sided post, and the door and window as dark quads. Faces of one kind stand 2 cm or more apart.
 */
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import type { CabinPlan } from "../../sim/forest/cabin.js";
import { PORCH_DEPTH } from "../../sim/forest/cabin.js";
import { MeshBuilder, hash01, type MeshArrays, type Rgb, type Vec3 } from "../town/meshBuilder.js";
import type { LayerName } from "../town/townLayers.js";
import type { Fx, Surface, UvFrame, WearKind } from "../town/townSurface.js";

export type CabinLod = 0 | 1;
export type { MeshArrays };

// ---- Sizes, metres.
const WALL = 0.1;
const BOARD = 0.2;
const DECK = 0.12;
const DECK_OUT = 0.05;
const RIM = 0.18;
const RIM_THICK = 0.08;
const PIER = 0.4;
const PIER_SINK = 0.3;
const DOOR_W = 0.85;
const DOOR_H = 1.95;
const WIN_W = 0.9;
const WIN_SILL = 1.0;
const FRAME = 0.06;
const MULL = 0.04;
const SLAB = 0.06;
const OVER = 0.4;
const FASCIA = 0.14;
const RISE = 0.2;
const TREAD = 0.28;
const STEP_W = 1.0;
/** The boards go this far into the roof's slab. */
const INTO_ROOF = 0.02;

// ---- Colours: the flat colour (where textures have not landed) and the tint a layer is multiplied by.
const DARK: Rgb = [0.018, 0.016, 0.014];
const GLASS: Rgb = [0.13, 0.15, 0.16];
const WALL_COL: Rgb = [0.42, 0.39, 0.34];
const WALL_TINT: Rgb = [3.4, 3.3, 3.15];
const TRIM_COL: Rgb = [0.3, 0.26, 0.21];
const TRIM_TINT: Rgb = [2.5, 2.3, 2.1];
const DECK_COL: Rgb = [0.38, 0.35, 0.3];
const DECK_TINT: Rgb = [3.0, 2.8, 2.6];
const UNDER_COL: Rgb = [0.1, 0.085, 0.07];
const STONE_COL: Rgb = [0.3, 0.29, 0.26];
const STONE_TINT: Rgb = [3.4, 3.4, 3.3];
const METAL_COL: Rgb = [0.3, 0.2, 0.14];
const METAL_TINT: Rgb = [1.35, 1.1, 0.9];
const SHINGLE_COL: Rgb = [0.15, 0.14, 0.12];
const SHINGLE_TINT: Rgb = [0.3, 0.28, 0.24];
const RUST_COL: Rgb = [0.4, 0.2, 0.1];
const RUST_TINT: Rgb = [1.0, 0.7, 0.55];
const LOG_COL: Rgb = [0.3, 0.22, 0.14];
const LOG_END: Rgb = [0.5, 0.42, 0.3];

type L3 = readonly [number, number, number];

/** What a face is made of. */
export type Look = {
  readonly layer: LayerName;
  readonly tint: Rgb;
  readonly colour: Rgb;
  readonly wear?: number | ((p: Vec3) => number);
  readonly kind?: WearKind;
  readonly wear2?: number;
  readonly kind2?: WearKind;
  readonly streaks?: boolean;
  /** Boards that stand: the texture on its side. */
  readonly turned?: boolean;
  /** Metres the texture is moved along its run, for a variation of its own. */
  readonly shift?: number;
};

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** The cabin's frame and what it draws into. */
class Cx {
  readonly hw: number;
  readonly hd: number;
  readonly porch: number;
  readonly floor: number;
  readonly eave: number;
  readonly ridge: number;
  constructor(readonly m: MeshBuilder, readonly p: CabinPlan) {
    this.hw = p.width / 2;
    this.hd = p.depth / 2;
    this.porch = p.porch ? PORCH_DEPTH : 0;
    this.floor = p.floor;
    this.eave = p.floor + p.eave;
    this.ridge = p.floor + p.ridge;
  }
  /** The world point of the local point `(s, f)` at height `y`. */
  w(s: number, f: number, y: number): Vec3 {
    return [this.p.x - this.p.fz * s + this.p.fx * f, y, this.p.z + this.p.fx * s + this.p.fz * f];
  }
  /** The world direction of the local direction `(ds, df, dy)`. */
  d(ds: number, df: number, dy: number): Vec3 {
    return [-this.p.fz * ds + this.p.fx * df, dy, this.p.fx * ds + this.p.fz * df];
  }
  ground(s: number, f: number): number {
    const q = this.w(s, f, 0);
    return elevationSampleAt(this.p.seed, q[0], q[2]).h;
  }
  /** The lowest of the ground under four corners of a footprint. */
  groundLow(s0: number, f0: number, s1: number, f1: number): number {
    return Math.min(this.ground(s0, f0), this.ground(s1, f0), this.ground(s1, f1), this.ground(s0, f1));
  }
  groundMean(s0: number, f0: number, s1: number, f1: number): number {
    return (this.ground(s0, f0) + this.ground(s1, f0) + this.ground(s1, f1) + this.ground(s0, f1)) / 4;
  }

  /** A face: local corners, the local direction it faces, and its look (flat colour where `look` is a colour). */
  face(pts: readonly L3[], out: L3, look: Look | Rgb, fx?: Fx): void {
    const wp = pts.map((q): Vec3 => this.w(q[0], q[1], q[2]));
    const hint = this.d(out[0], out[1], out[2]);
    if (Array.isArray(look)) {
      this.m.poly(wp, hint, look as Rgb, undefined, fx);
      return;
    }
    const lk = look as Look;
    const o = wp[0] as Vec3;
    let frame: UvFrame;
    if (Math.abs(out[2]) > 0.7) {
      // Level: the texture runs along the front, across the side.
      frame = { origin: shifted(o, this.d(0, 1, 0), lk.shift ?? 0), u: this.d(0, 1, 0), v: this.d(1, 0, 0) };
    } else {
      const t = this.d(-out[1], out[0], 0);
      const l = Math.sqrt(t[0] * t[0] + t[2] * t[2]) || 1;
      const tt: Vec3 = [t[0] / l, 0, t[2] / l];
      const origin = shifted(o, tt, lk.shift ?? 0);
      frame = lk.turned === true ? { origin, u: [0, 1, 0], v: tt } : { origin, u: tt, v: [0, 1, 0] };
    }
    this.m.poly(wp, hint, lk.colour, surfaceOf(lk, frame), fx);
  }

  /** A face on the sloped roof: its frame runs along an edge `a` to `b` and up toward `toward` (local points). */
  slope(pts: readonly L3[], out: L3, look: Look, a: L3, b: L3, toward: L3, fx?: Fx): void {
    const wp = pts.map((q): Vec3 => this.w(q[0], q[1], q[2]));
    const A = this.w(a[0], a[1], a[2]);
    const B = this.w(b[0], b[1], b[2]);
    const C = this.w(toward[0], toward[1], toward[2]);
    const u = unit([B[0] - A[0], B[1] - A[1], B[2] - A[2]]);
    const rx = C[0] - A[0];
    const ry = C[1] - A[1];
    const rz = C[2] - A[2];
    const dd = rx * u[0] + ry * u[1] + rz * u[2];
    const v = unit([rx - u[0] * dd, ry - u[1] * dd, rz - u[2] * dd]);
    const origin = shifted(A, u, look.shift ?? 0);
    this.m.poly(wp, this.d(out[0], out[1], out[2]), look.colour, surfaceOf(look, { origin, u, v }), fx);
  }

  /**
   * A box in the cabin's frame: centre `(cs, cf)`, its long axis `(as, af)` (a unit vector), half sizes along it and across it (the across axis is the axis turned a quarter), from `y0` to `y1`. `faces` says which of
   * `[+a end, -a end, +b side, -b side, top, bottom]` are laid (the rest are hidden by what they touch).
   */
  box(cs: number, cf: number, as: number, af: number, hu: number, hv: number, y0: number, y1: number, faces: readonly boolean[], look: Look | Rgb, sideLook?: Look | Rgb): void {
    const bs = -af;
    const bf = as;
    const c = (su: number, sv: number): [number, number] => [cs + as * hu * su + bs * hv * sv, cf + af * hu * su + bf * hv * sv];
    const [p00, p10, p11, p01] = [c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)];
    const side = sideLook ?? look;
    const wallOf = (a: [number, number], b: [number, number], out: L3, lk: Look | Rgb): void => this.face([[a[0], a[1], y0], [b[0], b[1], y0], [b[0], b[1], y1], [a[0], a[1], y1]], out, lk);
    if (faces[0] === true) wallOf(p10, p11, [as, af, 0], side);
    if (faces[1] === true) wallOf(p01, p00, [-as, -af, 0], side);
    if (faces[2] === true) wallOf(p11, p01, [bs, bf, 0], side);
    if (faces[3] === true) wallOf(p00, p10, [-bs, -bf, 0], side);
    if (faces[4] === true) this.face([[p00[0], p00[1], y1], [p10[0], p10[1], y1], [p11[0], p11[1], y1], [p01[0], p01[1], y1]], [0, 0, 1], look);
    if (faces[5] === true) this.face([[p00[0], p00[1], y0], [p10[0], p10[1], y0], [p11[0], p11[1], y0], [p01[0], p01[1], y0]], [0, 0, -1], look);
  }
}

export function unit(a: Vec3): Vec3 {
  const l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : a;
}

export function shifted(o: Vec3, t: Vec3, by: number): Vec3 {
  return [o[0] - t[0] * by, o[1] - t[1] * by, o[2] - t[2] * by];
}

export function surfaceOf(look: Look, frame: UvFrame): Surface {
  return {
    layer: look.layer,
    frame,
    tint: look.tint,
    ...(look.wear === undefined ? {} : { wear: look.wear }),
    ...(look.kind === undefined ? {} : { wearKind: look.kind }),
    ...(look.wear2 === undefined ? {} : { wear2: look.wear2 }),
    ...(look.kind2 === undefined ? {} : { wearKind2: look.kind2 }),
    ...(look.streaks === true ? { streaks: true } : {}),
  };
}


/** Weathered boards, varied by a number of their own, wearing more toward the floor. */
function boards(c: Cx, id: number, turned = true, lift = 1.3): Look {
  const v = 0.74 + 0.4 * hash01(id, 11);
  const f0 = c.floor;
  return {
    layer: "planks_weathered",
    tint: [WALL_TINT[0] * v, WALL_TINT[1] * v, WALL_TINT[2] * v],
    colour: [WALL_COL[0] * v, WALL_COL[1] * v, WALL_COL[2] * v],
    wear: (p: Vec3): number => 0.12 + 0.55 * clamp01(1 - (p[1] - f0) / lift),
    kind: "grime",
    wear2: 0.12 + 0.12 * hash01(id, 12),
    kind2: "moss",
    turned,
    shift: 2 * hash01(id, 13),
  };
}

const trim = (c: Cx, id: number): Look => {
  const v = 0.8 + 0.3 * hash01(id, 21);
  return { layer: "planks_weathered", tint: [TRIM_TINT[0] * v, TRIM_TINT[1] * v, TRIM_TINT[2] * v], colour: [TRIM_COL[0] * v, TRIM_COL[1] * v, TRIM_COL[2] * v], wear: 0.25, kind: "grime", wear2: 0.1, kind2: "moss", shift: 2 * hash01(id, 22) };
};
const deckLook = (id: number): Look => {
  const v = 0.8 + 0.3 * hash01(id, 31);
  return { layer: "planks_weathered", tint: [DECK_TINT[0] * v, DECK_TINT[1] * v, DECK_TINT[2] * v], colour: [DECK_COL[0] * v, DECK_COL[1] * v, DECK_COL[2] * v], wear: 0.4, kind: "grime", wear2: 0.18, kind2: "moss", shift: 2 * hash01(id, 32) };
};
const stoneLook = (id: number): Look => {
  const v = 0.8 + 0.3 * hash01(id, 41);
  return { layer: "stone", tint: [STONE_TINT[0] * v, STONE_TINT[1] * v, STONE_TINT[2] * v], colour: [STONE_COL[0] * v, STONE_COL[1] * v, STONE_COL[2] * v], wear: 0.3, kind: "moss", shift: 2 * hash01(id, 42) };
};

// ---------------------------------------------------------------------------------------------------------------- the roof

/** The roof's numbers, as every part that meets it reads them. */
class Roof {
  readonly fS: number;
  readonly fE: number;
  readonly stations: number[];
  constructor(readonly c: Cx) {
    this.fS = -c.hd - OVER;
    this.fE = c.hd + c.porch + OVER;
    const base = [this.fS, -c.hd, c.hd];
    if (c.porch > 0) base.push(c.hd + c.porch);
    base.push(this.fE);
    const out: number[] = [];
    for (let k = 0; k < base.length - 1; k++) {
      const a = base[k] as number;
      const b = base[k + 1] as number;
      const n = Math.max(1, Math.round((b - a) / 1.1));
      for (let i = 0; i < n; i++) out.push(a + ((b - a) * i) / n);
    }
    out.push(this.fE);
    this.stations = out;
  }
  /** The ridge's top at `f`: the plan's height, sagging at mid-length. */
  rt(f: number): number {
    const mid = (this.fS + this.fE) / 2;
    const half = (this.fE - this.fS) / 2;
    const t = (f - mid) / half;
    return this.c.ridge - this.c.p.sag * (1 - t * t);
  }
  /** How steeply the slope falls at `f`, metres a metre. */
  kk(f: number): number {
    return (this.rt(f) - (this.c.eave + SLAB)) / this.c.hw;
  }
  top(s: number, f: number): number {
    return this.rt(f) - this.kk(f) * Math.abs(s);
  }
  bottom(s: number, f: number): number {
    return this.top(s, f) - SLAB;
  }
}

// ---------------------------------------------------------------------------------------------------------------- walls

type Opening = { readonly u0: number; readonly u1: number; readonly y0: number; readonly y1: number };

type Wall = {
  readonly id: number;
  /** The wall's start, in local s and f, and its direction and outward normal. */
  readonly o: readonly [number, number];
  readonly dir: readonly [number, number];
  readonly n: readonly [number, number];
  readonly len: number;
  readonly top: (u: number) => number;
  /** Where a gable's apex is, along the wall, or -1. */
  readonly apex: number;
  readonly openings: readonly Opening[];
  readonly stations: readonly number[];
  readonly missing: readonly number[];
};

/** `n` equal steps from `a` to `b`, the first station included, the last not. */
function steps(a: number, b: number, n: number, out: number[]): void {
  for (let i = 0; i < n; i++) out.push(a + ((b - a) * i) / n);
}

function boardStations(a: number, b: number, out: number[], evenly = 0): void {
  const n = evenly > 0 ? evenly : Math.max(1, Math.round((b - a) / BOARD));
  steps(a, b, n, out);
}

function wallPoint(w: Wall, u: number, y: number, k: number): L3 {
  return [w.o[0] + w.dir[0] * u - w.n[0] * k, w.o[1] + w.dir[1] * u - w.n[1] * k, y];
}

function wallBoards(c: Cx, w: Wall): void {
  const f0 = c.floor;
  const st = w.stations;
  const out: L3 = [w.n[0], w.n[1], 0];
  for (let k = 0; k + 1 < st.length; k++) {
    const u0 = st[k] as number;
    const u1 = st[k + 1] as number;
    const mid = (u0 + u1) / 2;
    if (w.missing.includes(k)) {
      // A gap in the wall: the two boards beside it show their edges, and the dark of the room behind.
      // The room's dark behind the gap, facing out (the inner wall faces the room, and is not there from outside).
      c.face([wallPoint(w, u0, f0, WALL), wallPoint(w, u1, f0, WALL), wallPoint(w, u1, w.top(u1), WALL), wallPoint(w, u0, w.top(u0), WALL)], out, DARK);
      for (const [u, sgn] of [[u0, 1], [u1, -1]] as const) {
        c.face([wallPoint(w, u, f0, 0), wallPoint(w, u, f0, WALL), wallPoint(w, u, w.top(u), WALL), wallPoint(w, u, w.top(u), 0)], [w.dir[0] * sgn, w.dir[1] * sgn, 0], trim(c, w.id * 97 + k));
      }
      continue;
    }
    const open = w.openings.find((o) => mid > o.u0 && mid < o.u1);
    const look = boards(c, w.id * 97 + k);
    const piece = (ya: number, yb0: number | null, yb1: number | null): void => {
      const t0 = yb0 ?? ya;
      const t1 = yb1 ?? ya;
      c.face([wallPoint(w, u0, ya, 0), wallPoint(w, u1, ya, 0), wallPoint(w, u1, t1, 0), wallPoint(w, u0, t0, 0)], out, look);
    };
    if (open === undefined) {
      piece(f0, w.top(u0), w.top(u1));
    } else {
      if (open.y0 > f0 + 1e-6) piece(f0, open.y0, open.y0);
      piece(open.y1, w.top(u0), w.top(u1));
    }
  }
}

/** The room's side of a wall: near black, in a piece for each run between openings and above and below each. */
function wallInner(c: Cx, w: Wall): void {
  const f0 = c.floor;
  const apex = w.apex;
  const out: L3 = [-w.n[0], -w.n[1], 0];
  const piece = (ua: number, ub: number, ya: number): void => {
    if (ub - ua < 1e-6) return;
    const pts: L3[] = [wallPoint(w, ua, ya, WALL), wallPoint(w, ub, ya, WALL), wallPoint(w, ub, w.top(ub), WALL)];
    if (apex > ua + 1e-6 && apex < ub - 1e-6) pts.push(wallPoint(w, apex, w.top(apex), WALL));
    pts.push(wallPoint(w, ua, w.top(ua), WALL));
    c.face(pts, out, DARK);
  };
  const ops = [...w.openings].sort((a, b) => a.u0 - b.u0);
  let at = 0;
  for (const o of ops) {
    piece(at, o.u0, f0);
    piece(o.u0, o.u1, o.y1);
    if (o.y0 > f0 + 1e-6) {
      c.face([wallPoint(w, o.u0, f0, WALL), wallPoint(w, o.u1, f0, WALL), wallPoint(w, o.u1, o.y0, WALL), wallPoint(w, o.u0, o.y0, WALL)], out, DARK);
    }
    at = o.u1;
  }
  piece(at, w.len, f0);
}

/** The faces of an opening's depth: its two jambs and its head (and its sill where `sill`). */
function reveals(c: Cx, w: Wall, o: Opening, sill: boolean, look: Look): void {
  c.face([wallPoint(w, o.u0, o.y0, 0), wallPoint(w, o.u0, o.y0, WALL), wallPoint(w, o.u0, o.y1, WALL), wallPoint(w, o.u0, o.y1, 0)], [w.dir[0], w.dir[1], 0], look);
  c.face([wallPoint(w, o.u1, o.y0, WALL), wallPoint(w, o.u1, o.y0, 0), wallPoint(w, o.u1, o.y1, 0), wallPoint(w, o.u1, o.y1, WALL)], [-w.dir[0], -w.dir[1], 0], look);
  c.face([wallPoint(w, o.u0, o.y1, 0), wallPoint(w, o.u0, o.y1, WALL), wallPoint(w, o.u1, o.y1, WALL), wallPoint(w, o.u1, o.y1, 0)], [0, 0, -1], look);
  if (sill) c.face([wallPoint(w, o.u0, o.y0, WALL), wallPoint(w, o.u0, o.y0, 0), wallPoint(w, o.u1, o.y0, 0), wallPoint(w, o.u1, o.y0, WALL)], [0, 0, 1], look);
}

/** Which of a wall's boards are missing (two or three, never beside one another, never the first or last). */
function missingOf(c: Cx, count: number, id: number): number[] {
  const want = 2 + (c.p.hash >>> 20 & 1);
  const out: number[] = [];
  for (let t = 0; t < 40 && out.length < want; t++) {
    const k = 1 + Math.floor(hash01(c.p.hash ^ (t * 7919), id) * (count - 2));
    if (k < 1 || k > count - 2) continue;
    if (out.some((q) => Math.abs(q - k) < 2)) continue;
    out.push(k);
  }
  return out;
}

function walls(c: Cx, roof: Roof): void {
  const { hw, hd, floor: f0 } = c;
  const p = c.p;
  const sideTop = (): number => c.eave + INTO_ROOF;
  // Front: the gable with the door.
  {
    const du = DOOR_W / 2;
    const st: number[] = [];
    boardStations(0, hw - du, st);
    steps(hw - du, hw + du, 4, st);
    boardStations(hw + du, 2 * hw, st);
    st.push(2 * hw);
    const open: Opening = { u0: hw - du, u1: hw + du, y0: f0, y1: f0 + DOOR_H };
    const front: Wall = { id: 1, o: [-hw, hd], dir: [1, 0], n: [0, 1], len: 2 * hw, top: (u) => roof.bottom(u - hw, hd) + INTO_ROOF, apex: hw, openings: [open], stations: st, missing: [] };
    wallBoards(c, front);
    wallInner(c, front);
    reveals(c, front, open, false, trim(c, 5));
    doorLeaf(c, hd, du);
  }
  // Back: the gable with boards missing.
  {
    const st: number[] = [];
    boardStations(0, hw, st);
    boardStations(hw, 2 * hw, st);
    st.push(2 * hw);
    const back: Wall = { id: 2, o: [-hw, -hd], dir: [1, 0], n: [0, -1], len: 2 * hw, top: (u) => roof.bottom(u - hw, -hd) + INTO_ROOF, apex: hw, openings: [], stations: st, missing: missingOf(c, st.length - 1, 2) };
    wallBoards(c, back);
    wallInner(c, back);
  }
  // The sides: eave walls, one with the window.
  for (const side of [-1, 1] as const) {
    const win = side === p.windowSide;
    const st: number[] = [];
    let ops: Opening[] = [];
    if (win) {
      const a = hd - WIN_W / 2;
      const b = hd + WIN_W / 2;
      boardStations(0, a, st);
      steps(a, b, 4, st);
      boardStations(b, 2 * hd, st);
      ops = [{ u0: a, u1: b, y0: f0 + WIN_SILL, y1: f0 + WIN_SILL + WIN_W }];
    } else {
      boardStations(0, 2 * hd, st);
    }
    st.push(2 * hd);
    const wall: Wall = { id: side === 1 ? 3 : 4, o: [side * hw, -hd], dir: [0, 1], n: [side, 0], len: 2 * hd, top: sideTop, apex: -1, openings: ops, stations: st, missing: [] };
    wallBoards(c, wall);
    wallInner(c, wall);
    if (win && ops[0] !== undefined) windowOf(c, wall, ops[0]);
  }
}

// ---------------------------------------------------------------------------------------------------------------- the door and the window

function doorLeaf(c: Cx, hd: number, du: number): void {
  const p = c.p;
  const f0 = c.floor;
  const sgn = (p.hash >>> 17) & 1 ? 1 : -1;
  const y0 = f0 + 0.01;
  const y1 = f0 + DOOR_H - 0.03;
  const width = DOOR_W - 0.02;
  if (p.door === 0) {
    // Shut: four boards set back in the reveal, two ledges over them.
    const fl = hd - 0.04;
    const wb = width / 4;
    const s0 = -width / 2;
    for (let k = 0; k < 4; k++) {
      c.face([[s0 + wb * k, fl, y0], [s0 + wb * (k + 1), fl, y0], [s0 + wb * (k + 1), fl, y1], [s0 + wb * k, fl, y1]], [0, 1, 0], boards(c, 700 + k, true, 1.0));
    }
    for (const y of [y0 + 0.3, y1 - 0.38]) {
      c.box(0, fl + 0.0125, 1, 0, width / 2 - 0.02, 0.0125, y, y + 0.12, [true, true, true, false, true, true], trim(c, 710 + Math.floor(y * 10)));
    }
    return;
  }
  if (p.door === 1) {
    // Ajar: hinged at one jamb on the line f = hd - 0.07, swung inward by the (4, 3, 5) triangle: 0.8 across, 0.6 into the room.
    const fh = hd - 0.07;
    const sh = sgn * (du - 0.01);
    const ds = -sgn * 0.8;
    const df = -0.6;
    const nSide: readonly [number, number] = [-df, ds];
    // The face that looks out has a positive front component.
    const fwd: readonly [number, number] = nSide[1] > 0 ? nSide : [-nSide[0], -nSide[1]];
    const th = 0.02;
    const wb = width / 4;
    for (let k = 0; k < 4; k++) {
      const a: L3 = [sh + ds * wb * k + fwd[0] * th, fh + df * wb * k + fwd[1] * th, y0];
      const b: L3 = [sh + ds * wb * (k + 1) + fwd[0] * th, fh + df * wb * (k + 1) + fwd[1] * th, y0];
      c.face([a, b, [b[0], b[1], y1], [a[0], a[1], y1]], [fwd[0], fwd[1], 0], boards(c, 700 + k, true, 1.0));
    }
    // Its free edge.
    const e0: L3 = [sh + ds * width + fwd[0] * th, fh + df * width + fwd[1] * th, y0];
    const e1: L3 = [sh + ds * width - fwd[0] * th, fh + df * width - fwd[1] * th, y0];
    c.face([e0, e1, [e1[0], e1[1], y1], [e0[0], e0[1], y1]], [ds, df, 0], trim(c, 720));
    return;
  }
  // Gone: one board left at the hinge side, against the jamb.
  const fl = hd - 0.04;
  const sj = sgn * (du - 0.01);
  const sa = sgn > 0 ? sj - 0.2 : sj;
  c.face([[sa, fl, y0], [sa + 0.2, fl, y0], [sa + 0.2, fl, y1 - 0.15], [sa, fl, y1 - 0.15]], [0, 1, 0], boards(c, 730, true, 1.0));
}

function windowOf(c: Cx, w: Wall, o: Opening): void {
  const p = c.p;
  const out: L3 = [w.n[0], w.n[1], 0];
  const du = o.u1 - o.u0;
  const ym = (o.y0 + o.y1) / 2;
  const um = (o.u0 + o.u1) / 2;
  const look = trim(c, 40);
  // A member of the frame: a box across the whole depth of the wall, laid on its outer face, its face toward the opening and the room's.
  const member = (ua: number, ub: number, ya: number, yb: number, toward: L3, id: number): void => {
    const lk = trim(c, id);
    c.face([wallPoint(w, ua, ya, 0), wallPoint(w, ub, ya, 0), wallPoint(w, ub, yb, 0), wallPoint(w, ua, yb, 0)], out, lk);
    c.face([wallPoint(w, ub, ya, WALL), wallPoint(w, ua, ya, WALL), wallPoint(w, ua, yb, WALL), wallPoint(w, ub, yb, WALL)], [-out[0], -out[1], 0], DARK);
    // The face toward the opening.
    if (toward[2] === 0) {
      const u = toward[0] > 0 ? ub : ua;
      const sg = toward[0] > 0 ? 1 : -1;
      void sg;
      const a = wallPoint(w, u, ya, 0);
      const b = wallPoint(w, u, ya, WALL);
      const cc = wallPoint(w, u, yb, WALL);
      const d = wallPoint(w, u, yb, 0);
      c.face([a, b, cc, d], [toward[0] * w.dir[0], toward[0] * w.dir[1], 0], lk);
    } else {
      const y = toward[2] > 0 ? yb : ya;
      c.face([wallPoint(w, ua, y, 0), wallPoint(w, ua, y, WALL), wallPoint(w, ub, y, WALL), wallPoint(w, ub, y, 0)], [0, 0, toward[2] > 0 ? -1 : 1], lk);
    }
  };
  // The head faces down into the opening (its toward is up in the wall); the sill faces up.
  member(o.u0, o.u1, o.y1 - FRAME, o.y1, [0, 0, 1], 41);
  member(o.u0, o.u1, o.y0, o.y0 + FRAME, [0, 0, -1], 42);
  member(o.u0, o.u0 + FRAME, o.y0 + FRAME, o.y1 - FRAME, [1, 0, 0], 43);
  member(o.u1 - FRAME, o.u1, o.y0 + FRAME, o.y1 - FRAME, [-1, 0, 0], 44);
  void look;
  // The mullions, on the outer half of the depth; the panes behind them.
  const mh = MULL / 2;
  const yi0 = o.y0 + FRAME;
  const yi1 = o.y1 - FRAME;
  const ui0 = o.u0 + FRAME;
  const ui1 = o.u1 - FRAME;
  const face6 = (ua: number, ub: number, ya: number, yb: number, id: number): void => {
    const lk = trim(c, id);
    c.face([wallPoint(w, ua, ya, 0), wallPoint(w, ub, ya, 0), wallPoint(w, ub, yb, 0), wallPoint(w, ua, yb, 0)], out, lk);
    c.face([wallPoint(w, ua, ya, 0), wallPoint(w, ua, ya, WALL / 2), wallPoint(w, ua, yb, WALL / 2), wallPoint(w, ua, yb, 0)], [w.dir[0] * -1, w.dir[1] * -1, 0], lk);
    c.face([wallPoint(w, ub, ya, WALL / 2), wallPoint(w, ub, ya, 0), wallPoint(w, ub, yb, 0), wallPoint(w, ub, yb, WALL / 2)], [w.dir[0], w.dir[1], 0], lk);
    c.face([wallPoint(w, ua, ya, WALL / 2), wallPoint(w, ua, ya, 0), wallPoint(w, ub, ya, 0), wallPoint(w, ub, ya, WALL / 2)], [0, 0, 1], lk);
    c.face([wallPoint(w, ua, yb, 0), wallPoint(w, ua, yb, WALL / 2), wallPoint(w, ub, yb, WALL / 2), wallPoint(w, ub, yb, 0)], [0, 0, -1], lk);
  };
  // The vertical mullion's faces toward the panes are its own sides; the horizontal one stops at the vertical's faces, so no two lie in one plane.
  face6(um - mh, um + mh, yi0, yi1, 45);
  face6(ui0, um - mh, ym - mh, ym + mh, 46);
  face6(um + mh, ui1, ym - mh, ym + mh, 47);
  // Four panes, at the depth of the mullions' backs.
  const kPane = WALL / 2;
  const cells: readonly (readonly [number, number, number, number])[] = [
    [ui0, um - mh, ym + mh, yi1],
    [um + mh, ui1, ym + mh, yi1],
    [ui0, um - mh, yi0, ym - mh],
    [um + mh, ui1, yi0, ym - mh],
  ];
  for (let k = 0; k < 4; k++) {
    const [ua, ub, ya, yb] = cells[k] as readonly [number, number, number, number];
    const broken = ((p.panes >>> k) & 1) === 1;
    if (!broken) {
      c.face([wallPoint(w, ua, ya, kPane), wallPoint(w, ub, ya, kPane), wallPoint(w, ub, yb, kPane), wallPoint(w, ua, yb, kPane)], out, GLASS);
    } else if (hash01(p.hash, 50 + k) < 0.7) {
      // A shard standing in the frame at the cell's top corner, pointing down into the opening.
      const ux = hash01(p.hash, 60 + k) < 0.5 ? ua : ub;
      const sg = ux === ua ? 1 : -1;
      const sh = 0.07 + 0.06 * hash01(p.hash, 70 + k);
      c.face([wallPoint(w, ux, yb, kPane), wallPoint(w, ux + sg * sh * 0.7, yb, kPane), wallPoint(w, ux, yb - sh * 1.6, kPane)], out, GLASS);
    }
  }
  void du;
  if (p.boarded) {
    // Three planks across the outside, nailed on, uneven.
    for (let k = 0; k < 3; k++) {
      const yc = o.y0 + 0.12 + k * 0.33 + (hash01(p.hash, 80 + k) - 0.5) * 0.08;
      const tilt = (hash01(p.hash, 90 + k) - 0.5) * 0.1;
      const lean = (hash01(p.hash, 95 + k) - 0.5) * 0.12;
      const ua = o.u0 - 0.1 + lean;
      const ub = o.u1 + 0.1 + lean * 0.5;
      const ya = yc;
      const yb = yc + 0.17;
      const th = 0.03;
      const quad = (k2: number, a: L3, b: L3, cc: L3, d: L3, dir: L3): void => c.face([a, b, cc, d], dir, trim(c, 100 + k * 10 + k2));
      void quad;
      const pa = (u: number, y: number, kk: number): L3 => wallPoint(w, u, y, -kk);
      const frontFace = [pa(ua, ya - tilt, th), pa(ub, ya + tilt, th), pa(ub, yb + tilt, th), pa(ua, yb - tilt, th)];
      c.face(frontFace, out, trim(c, 100 + k));
      c.face([pa(ua, yb - tilt, th), pa(ub, yb + tilt, th), pa(ub, yb + tilt, 0), pa(ua, yb - tilt, 0)], [0, 0, 1], trim(c, 110 + k));
      c.face([pa(ua, ya - tilt, 0), pa(ub, ya + tilt, 0), pa(ub, ya + tilt, th), pa(ua, ya - tilt, th)], [0, 0, -1], trim(c, 120 + k));
      c.face([pa(ua, ya - tilt, 0), pa(ua, ya - tilt, th), pa(ua, yb - tilt, th), pa(ua, yb - tilt, 0)], [-w.dir[0], -w.dir[1], 0], trim(c, 130 + k));
      c.face([pa(ub, ya + tilt, th), pa(ub, ya + tilt, 0), pa(ub, yb + tilt, 0), pa(ub, yb + tilt, th)], [w.dir[0], w.dir[1], 0], trim(c, 140 + k));
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------- stands

function stands(c: Cx): void {
  const { hw, hd, porch, floor: f0, p } = c;
  const so = hw + DECK_OUT;
  const fa = -hd - DECK_OUT;
  const fb = hd + porch + DECK_OUT;
  const dTop = f0;
  const dBot = f0 - DECK;
  // The piers.
  for (let k = 0; k < p.piers.length; k++) {
    const q = p.piers[k] as { s: number; f: number; ground: number };
    c.box(q.s, q.f, 1, 0, PIER / 2, PIER / 2, q.ground - PIER_SINK, dBot, [true, true, true, true, false, false], stoneLook(k));
  }
  // The deck's four edges, and the rim joist under each: front and back full across, the sides between them.
  const edge = (a: [number, number], b: [number, number], out: L3, id: number): void => {
    c.face([[a[0], a[1], dBot], [b[0], b[1], dBot], [b[0], b[1], dTop], [a[0], a[1], dTop]], out, deckLook(id));
    c.face([[a[0], a[1], dBot - RIM + DECK], [b[0], b[1], dBot - RIM + DECK], [b[0], b[1], dBot], [a[0], a[1], dBot]], out, trim(c, 150 + id));
  };
  void edge;
  const rimLook = (id: number): Look => trim(c, 160 + id);
  const outer = (a: [number, number], b: [number, number], out: L3, id: number): void => {
    c.face([[a[0], a[1], dBot], [b[0], b[1], dBot], [b[0], b[1], dTop], [a[0], a[1], dTop]], out, deckLook(id));
    c.face([[a[0], a[1], dBot - RIM], [b[0], b[1], dBot - RIM], [b[0], b[1], dBot], [a[0], a[1], dBot]], out, rimLook(id));
  };
  outer([-so, fb], [so, fb], [0, 1, 0], 1);
  outer([so, fb], [so, fa], [1, 0, 0], 2);
  outer([so, fa], [-so, fa], [0, -1, 0], 3);
  outer([-so, fa], [-so, fb], [-1, 0, 0], 4);
  // The rim's underside and its inner faces, as a ring 8 cm wide; the deck's own underside inside it.
  const rt = RIM_THICK;
  const yb = dBot - RIM;
  c.face([[-so, fa, yb], [so, fa, yb], [so, fa + rt, yb], [-so, fa + rt, yb]], [0, 0, -1], rimLook(5));
  c.face([[-so, fb - rt, yb], [so, fb - rt, yb], [so, fb, yb], [-so, fb, yb]], [0, 0, -1], rimLook(6));
  c.face([[-so, fa + rt, yb], [-so + rt, fa + rt, yb], [-so + rt, fb - rt, yb], [-so, fb - rt, yb]], [0, 0, -1], rimLook(7));
  c.face([[so - rt, fa + rt, yb], [so, fa + rt, yb], [so, fb - rt, yb], [so - rt, fb - rt, yb]], [0, 0, -1], rimLook(8));
  const inner = (a: [number, number], b: [number, number], out: L3, id: number): void => c.face([[a[0], a[1], yb], [b[0], b[1], yb], [b[0], b[1], dBot], [a[0], a[1], dBot]], out, rimLook(id));
  inner([so - rt, fa + rt], [-so + rt, fa + rt], [0, 1, 0], 9);
  inner([-so + rt, fb - rt], [so - rt, fb - rt], [0, -1, 0], 10);
  inner([-so + rt, fa + rt], [-so + rt, fb - rt], [1, 0, 0], 11);
  inner([so - rt, fb - rt], [so - rt, fa + rt], [-1, 0, 0], 12);
  c.face([[-so + rt, fa + rt, dBot], [so - rt, fa + rt, dBot], [so - rt, fb - rt, dBot], [-so + rt, fb - rt, dBot]], [0, 0, -1], UNDER_COL);
  // The top: the room's floor, near black, inside the inner faces of the walls; the rest the planks.
  const ih = hw - WALL;
  const id2 = hd - WALL;
  c.face([[-ih, -id2, dTop], [ih, -id2, dTop], [ih, id2, dTop], [-ih, id2, dTop]], [0, 0, 1], DARK);
  const top = (a: [number, number], b: [number, number], k: number): void => c.face([[a[0], a[1], dTop], [b[0], a[1], dTop], [b[0], b[1], dTop], [a[0], b[1], dTop]], [0, 0, 1], deckLook(20 + k));
  top([-so, fa], [so, -id2], 0);
  top([-so, id2], [so, fb], 1);
  top([-so, -id2], [-ih, id2], 2);
  top([ih, -id2], [so, id2], 3);
  // The steps: from the deck's front edge down to the ground, solid under each tread and below the ground.
  const fe = fb;
  const g0 = c.groundLow(-STEP_W / 2, fe, STEP_W / 2, fe + TREAD);
  const drop = Math.max(0.05, dTop - g0);
  const n = Math.min(12, Math.max(2, Math.ceil(drop / RISE - 1e-9)));
  const rise = drop / n;
  for (let k = 1; k <= n; k++) {
    const fk0 = fe + (k - 1) * TREAD;
    const fk1 = fe + k * TREAD;
    const yTop = dTop - k * rise;
    const low = Math.min(c.groundLow(-STEP_W / 2, fk0, STEP_W / 2, fk1), yTop - 0.05) - 0.15;
    c.box(0, (fk0 + fk1) / 2, 1, 0, STEP_W / 2, TREAD / 2, low, yTop, [true, true, true, true, true, false], deckLook(30 + k), trim(c, 170 + k));
  }
}

/** The step blocks above are laid with their long axis across the front: axis (as, af) = (0, 1) puts "u" along f; a tread is 1.0 wide across s and 0.28 deep along f. */

// ---------------------------------------------------------------------------------------------------------------- the roof's parts

function roofOf(c: Cx, roof: Roof): void {
  const { hw, porch, p } = c;
  const so = hw + OVER;
  const st = roof.stations;
  const mossSide = -p.windowSide;
  const metal = p.roof === 0;
  const base: Look = metal
    ? { layer: "roof_metal", tint: METAL_TINT, colour: METAL_COL, wear: 0.4, kind: "rust", streaks: true }
    : { layer: "roof_shingle", tint: SHINGLE_TINT, colour: SHINGLE_COL, wear: 0.22, kind: "moss" };
  const mossy: Look = { ...base, wear: 0.85, kind: "moss", wear2: 0.2, kind2: "rust", streaks: false };
  const y = (s: number, f: number): number => roof.top(s, f);
  for (const sg of [-1, 1] as const) {
    const eaveEdge = (f: number): L3 => [sg * so, f, y(sg * so, f)];
    for (let k = 0; k + 1 < st.length; k++) {
      const f0 = st[k] as number;
      const f1 = st[k + 1] as number;
      const ridge0: L3 = [0, f0, y(0, f0)];
      const ridge1: L3 = [0, f1, y(0, f1)];
      const e0 = eaveEdge(f0);
      const e1 = eaveEdge(f1);
      const nrm: L3 = [sg * roof.kk((f0 + f1) / 2), 0, 1];
      const lerp = (a: L3, b: L3, t: number): L3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      if (sg === mossSide) {
        // The lower third (the eave's side of it) wears moss; the rest is the roof's own.
        const m0 = lerp(e0, ridge0, 1 / 3);
        const m1 = lerp(e1, ridge1, 1 / 3);
        c.slope([e0, e1, m1, m0], nrm, mossy, e0, e1, ridge0);
        c.slope([m0, m1, ridge1, ridge0], nrm, base, e0, e1, ridge0);
      } else {
        c.slope([e0, e1, ridge1, ridge0], nrm, base, e0, e1, ridge0);
      }
      // The slab's underside, near black under the roof and in the room; the fascia along the eave (seen from either side, as a thin board); the slab's edge at the ends.
      const dn = (q: L3): L3 => [q[0], q[1], q[2] - SLAB];
      c.face([dn(e0), dn(ridge0), dn(ridge1), dn(e1)], [0, 0, -1], UNDER_COL);
      c.face([[e0[0], e0[1], e0[2] - FASCIA], [e1[0], e1[1], e1[2] - FASCIA], e1, e0], [sg, 0, 0], trim(c, 200 + k), { both: true });
    }
    // The slab's edge at each end: the barge board.
    for (const [f, dirf] of [[roof.fS, -1], [roof.fE, 1]] as const) {
      const a: L3 = [0, f, y(0, f)];
      const b: L3 = eaveEdge(f);
      c.face([[a[0], a[1], a[2] - SLAB], [b[0], b[1], b[2] - SLAB], b, a], [0, dirf, 0], trim(c, 230 + (dirf > 0 ? 1 : 0) + (sg > 0 ? 2 : 0)), { both: true });
    }
  }
  void porch;
}

/** The porch's two posts, cut to the slope of the roof's underside. */
function porchPosts(c: Cx, roof: Roof): void {
  if (c.porch <= 0) return;
  const h = 0.07;
  const sp = c.hw - 0.2;
  const fp = c.hd + c.porch - 0.15;
  for (const sg of [-1, 1] as const) {
    const cs = sg * sp;
    const corners: [number, number][] = [[cs - h, fp - h], [cs + h, fp - h], [cs + h, fp + h], [cs - h, fp + h]];
    const topAt = (q: [number, number]): number => roof.bottom(q[0], q[1]) + 0.03;
    for (let k = 0; k < 4; k++) {
      const a = corners[k] as [number, number];
      const b = corners[(k + 1) % 4] as [number, number];
      const out: L3 = [b[1] - a[1], -(b[0] - a[0]), 0];
      c.face([[a[0], a[1], c.floor], [b[0], b[1], c.floor], [b[0], b[1], topAt(b)], [a[0], a[1], topAt(a)]], out, trim(c, 250 + k + (sg > 0 ? 4 : 0)));
    }
  }
}

function stovepipe(c: Cx, roof: Roof): void {
  const p = c.p;
  if (!p.stovepipe) return;
  const sg = p.windowSide; // the slope over the window's side, kept sunnier than the moss
  const r = 0.075;
  const s0 = sg * 0.9;
  const f0 = -c.hd * 0.35;
  const yTop = roof.top(s0, f0);
  const y0 = yTop - SLAB - 0.05;
  const y1 = yTop + 1.15;
  const lean: [number, number] = [0.07 * sg, 0.04];
  // Eight sides, as the corners of a regular octagon by exact numbers.
  const k = 0.7071067811865476;
  const ring: readonly [number, number][] = [[1, 0], [k, k], [0, 1], [-k, k], [-1, 0], [-k, -k], [0, -1], [k, -k]];
  const at = (i: number, top: boolean): L3 => {
    const q = ring[i % 8] as [number, number];
    const t = top ? 1 : 0;
    return [s0 + lean[0] * t + q[0] * r, f0 + lean[1] * t + q[1] * r, top ? y1 : y0];
  };
  for (let i = 0; i < 8; i++) {
    const m = ring[i] as [number, number];
    const m2 = ring[(i + 1) % 8] as [number, number];
    const look: Look = { layer: "rust", tint: RUST_TINT, colour: RUST_COL, wear: 0.2, kind: "rust", shift: 0.5 * i };
    c.face([at(i, false), at(i + 1, false), at(i + 1, true), at(i, true)], [m[0] + m2[0], m[1] + m2[1], 0], look);
  }
  // The cap: a cone over the pipe's mouth, wider than it.
  const rc = r * 1.5;
  const apex: L3 = [s0 + lean[0], f0 + lean[1], y1 + 0.1];
  for (let i = 0; i < 8; i++) {
    const m = ring[i] as [number, number];
    const m2 = ring[(i + 1) % 8] as [number, number];
    const a: L3 = [s0 + lean[0] + m[0] * rc, f0 + lean[1] + m[1] * rc, y1 - 0.03];
    const b: L3 = [s0 + lean[0] + m2[0] * rc, f0 + lean[1] + m2[1] * rc, y1 - 0.03];
    c.face([a, b, apex], [m[0] + m2[0], m[1] + m2[1], 0.8], { layer: "rust", tint: RUST_TINT, colour: RUST_COL, wear: 0.3, kind: "rust" });
  }
}

// ---------------------------------------------------------------------------------------------------------------- left about

function woodpile(c: Cx): void {
  const p = c.p;
  if (!p.woodpile) return;
  const sg = -p.windowSide;
  const depth = 0.42;
  const len = 1.5;
  const sIn = sg * (c.hw + DECK_OUT + 0.08);
  const sOut = sg * (c.hw + DECK_OUT + 0.08 + depth);
  const s0 = Math.min(sIn, sOut);
  const s1 = Math.max(sIn, sOut);
  const fa = -c.hd + 1.0;
  const fb = fa + len;
  const gl = c.groundLow(s0, fa, s1, fb);
  const gm = c.groundMean(s0, fa, s1, fb);
  const y0 = gl - 0.12;
  const rows = 6;
  const rowH = 0.15;
  const top = Math.max(gm, gl + 0.1) + rows * rowH;
  // The pile as a block, and the ends of its logs on the face away from the wall.
  const dark: Look = { layer: "planks_weathered", tint: [1.5, 1.3, 1.1], colour: [0.16, 0.12, 0.08], wear: 0.5, kind: "grime" };
  c.box((s0 + s1) / 2, (fa + fb) / 2, 0, 1, len / 2, depth / 2, y0, top, [true, true, true, true, true, false], dark);
  // The block's long faces: the sides the logs' ends show on, and the face to the wall (hidden).
  const faceS = sg * (c.hw + DECK_OUT + 0.08 + depth);
  const cols = 9;
  const rad = len / cols / 2 - 0.006;
  for (let r = 0; r < rows; r++) {
    const off = r % 2 === 0 ? 0 : rad;
    for (let q = 0; q < cols - (r % 2); q++) {
      const fc = fa + rad + 0.006 + off + q * 2 * (rad + 0.006);
      const yc = Math.max(gm, gl + 0.1) + rad + r * rowH;
      const id = r * 16 + q;
      const v = 0.8 + 0.4 * hash01(p.hash, 300 + id);
      endCap(c, faceS, fc, yc, rad * (0.92 + 0.08 * hash01(p.hash, 400 + id)), sg, [LOG_END[0] * v, LOG_END[1] * v, LOG_END[2] * v]);
    }
  }
}

/** The octagon of a log's end, stood off 2.5 cm from the face of the pile and facing away from the wall. */
function endCap(c: Cx, s: number, f: number, y: number, r: number, sg: number, colour: Rgb): void {
  const k = 0.7071067811865476;
  const ring: readonly [number, number][] = [[1, 0], [k, k], [0, 1], [-k, k], [-1, 0], [-k, -k], [0, -1], [k, -k]];
  const sc = s + sg * 0.025;
  c.face(ring.map(([a, b]): L3 => [sc, f + a * r, y + b * r]), [sg, 0, 0], colour);
}

function chair(c: Cx): void {
  const p = c.p;
  if (!p.chair) return;
  const onPorch = c.porch > 0;
  const sc = (hash01(p.hash, 500) < 0.5 ? -1 : 1) * 1.15;
  const fc = onPorch ? c.hd + c.porch * 0.55 : c.hd + 0.9;
  const base = onPorch ? c.floor : c.ground(sc, fc) - 0.02;
  const look: Look = { layer: "planks_weathered", tint: [2.8, 2.5, 2.2], colour: [0.36, 0.3, 0.22], wear: 0.45, kind: "grime", shift: 0.4 };
  const L = 0.2;
  const leg = 0.022;
  const seatY = base + 0.45;
  // Four legs (the back two run up to the top of the back), the seat, two slats and the top rail, all square to the cabin: it faces straight out from the front.
  for (const [ds, df, tall] of [[-1, -1, true], [1, -1, true], [-1, 1, false], [1, 1, false]] as const) {
    c.box(sc + ds * (L - leg), fc + df * (L - leg), 1, 0, leg, leg, base, tall ? base + 0.9 : seatY, [true, true, true, true, tall, false], look);
  }
  c.box(sc, fc, 1, 0, L, L, seatY, seatY + 0.03, [true, true, true, true, true, true], look);
  const backF = fc - (L - leg);
  c.box(sc, backF, 1, 0, L - leg, 0.012, base + 0.86, base + 0.9 - 0.0, [true, true, true, true, true, true], look);
  for (const ds of [-0.08, 0.08]) c.box(sc + ds, backF, 1, 0, 0.018, 0.01, seatY + 0.05, base + 0.8, [true, true, true, true, true, true], look);
}

function barrel(c: Cx): void {
  const p = c.p;
  if (!p.barrel) return;
  const sg = p.windowSide;
  const sc = sg * (c.hw + 0.34);
  const fc = -c.hd + 0.35;
  const g = c.groundLow(sc - 0.3, fc - 0.3, sc + 0.3, fc + 0.3);
  const y0 = g - 0.08;
  const heights = [0, 0.07, 0.2, 0.43, 0.66, 0.79, 0.86];
  const radii = [0.25, 0.27, 0.29, 0.3, 0.29, 0.27, 0.25];
  const k = 0.7071067811865476;
  const ring: readonly [number, number][] = [[1, 0], [k, k], [0, 1], [-k, k], [-1, 0], [-k, -k], [0, -1], [k, -k]];
  const hoop = new Set([0, 4]);
  for (let b = 0; b + 1 < heights.length; b++) {
    const look: Look = hoop.has(b)
      ? { layer: "rust", tint: RUST_TINT, colour: RUST_COL, wear: 0.3, kind: "rust", shift: b }
      : { layer: "planks_weathered", tint: [2.5, 2.3, 2.0], colour: [0.34, 0.27, 0.2], wear: 0.45, kind: "grime", turned: true, shift: b * 0.37 };
    for (let i = 0; i < 8; i++) {
      const m = ring[i] as [number, number];
      const m2 = ring[(i + 1) % 8] as [number, number];
      const r0 = radii[b] as number;
      const r1 = radii[b + 1] as number;
      const h0 = y0 + 0.0 + (heights[b] as number);
      const h1 = y0 + (heights[b + 1] as number);
      c.face([[sc + m[0] * r0, fc + m[1] * r0, h0], [sc + m2[0] * r0, fc + m2[1] * r0, h0], [sc + m2[0] * r1, fc + m2[1] * r1, h1], [sc + m[0] * r1, fc + m[1] * r1, h1]], [m[0] + m2[0], m[1] + m2[1], 0], look);
    }
  }
  const rt = radii[radii.length - 1] as number;
  c.face(ring.map(([a, b]): L3 => [sc + a * rt, fc + b * rt, y0 + (heights[heights.length - 1] as number)]), [0, 0, 1], { layer: "planks_weathered", tint: [1.8, 1.6, 1.4], colour: [0.2, 0.16, 0.12], wear: 0.5, kind: "grime" });
}

// ---------------------------------------------------------------------------------------------------------------- the far form

function far(c: Cx, roof: Roof): void {
  const { hw, hd, porch, floor: f0, p } = c;
  const so = hw + DECK_OUT;
  const fa = -hd - DECK_OUT;
  const fb = hd + porch + DECK_OUT;
  const low = Math.min(...p.piers.map((q) => q.ground)) - PIER_SINK;
  const wall = (id: number): Look => boards(c, id, true, 1.3);
  // The deck as a block down to the ground's lowest; the corner piers carry it on the downhill side by their own height.
  const dTop = f0;
  const dBot = f0 - DECK - RIM;
  c.face([[-so, fa, dTop], [so, fa, dTop], [so, fb, dTop], [-so, fb, dTop]], [0, 0, 1], deckLook(900));
  c.face([[-so, fb, dBot], [so, fb, dBot], [so, fb, dTop], [-so, fb, dTop]], [0, 1, 0], trim(c, 901));
  c.face([[so, fb, dBot], [so, fa, dBot], [so, fa, dTop], [so, fb, dTop]], [1, 0, 0], trim(c, 902));
  c.face([[so, fa, dBot], [-so, fa, dBot], [-so, fa, dTop], [so, fa, dTop]], [0, -1, 0], trim(c, 903));
  c.face([[-so, fa, dBot], [-so, fb, dBot], [-so, fb, dTop], [-so, fa, dTop]], [-1, 0, 0], trim(c, 904));
  // Under the deck: a skirt of stone down to the lowest pier's foot (the piers of the near form stand inside it), so that nothing of the far form's deck is seen to float on the downhill side.
  const sk = [
    [[-so + 0.3, fb - 0.3], [so - 0.3, fb - 0.3], [0, 1]],
    [[so - 0.3, fb - 0.3], [so - 0.3, fa + 0.3], [1, 0]],
    [[so - 0.3, fa + 0.3], [-so + 0.3, fa + 0.3], [0, -1]],
    [[-so + 0.3, fa + 0.3], [-so + 0.3, fb - 0.3], [-1, 0]],
  ] as const;
  for (let k = 0; k < 4; k++) {
    const [a, b, o] = sk[k] as readonly [readonly number[], readonly number[], readonly number[]];
    c.face([[a[0] as number, a[1] as number, low], [b[0] as number, b[1] as number, low], [b[0] as number, b[1] as number, dBot], [a[0] as number, a[1] as number, dBot]], [o[0] as number, o[1] as number, 0], stoneLook(910 + k));
  }
  // The walls.
  const wy0 = f0;
  const wy1 = c.eave + INTO_ROOF;
  const apexY = (f: number): number => roof.bottom(0, f) + INTO_ROOF;
  c.face([[-hw, hd, wy0], [hw, hd, wy0], [hw, hd, wy1], [0, hd, apexY(hd)], [-hw, hd, wy1]], [0, 1, 0], wall(1));
  c.face([[hw, -hd, wy0], [-hw, -hd, wy0], [-hw, -hd, wy1], [0, -hd, apexY(-hd)], [hw, -hd, wy1]], [0, -1, 0], wall(2));
  c.face([[hw, hd, wy0], [hw, -hd, wy0], [hw, -hd, wy1], [hw, hd, wy1]], [1, 0, 0], wall(3));
  c.face([[-hw, -hd, wy0], [-hw, hd, wy0], [-hw, hd, wy1], [-hw, -hd, wy1]], [-1, 0, 0], wall(4));
  // The door and the window, as dark quads on the walls.
  const o = 0.03;
  c.face([[-DOOR_W / 2, hd + o, f0], [DOOR_W / 2, hd + o, f0], [DOOR_W / 2, hd + o, f0 + DOOR_H], [-DOOR_W / 2, hd + o, f0 + DOOR_H]], [0, 1, 0], p.door === 2 ? DARK : [0.1, 0.08, 0.06]);
  const ws = p.windowSide;
  c.face(
    ws > 0
      ? [[hw + o, -WIN_W / 2, f0 + WIN_SILL], [hw + o, WIN_W / 2, f0 + WIN_SILL], [hw + o, WIN_W / 2, f0 + WIN_SILL + WIN_W], [hw + o, -WIN_W / 2, f0 + WIN_SILL + WIN_W]]
      : [[-hw - o, WIN_W / 2, f0 + WIN_SILL], [-hw - o, -WIN_W / 2, f0 + WIN_SILL], [-hw - o, -WIN_W / 2, f0 + WIN_SILL + WIN_W], [-hw - o, WIN_W / 2, f0 + WIN_SILL + WIN_W]],
    [ws, 0, 0],
    p.boarded ? [0.2, 0.17, 0.14] : GLASS,
  );
  // The roof: two slopes (the sag at its mean), over the porch as well.
  const so2 = hw + OVER;
  const fS = roof.fS;
  const fE = roof.fE;
  const mid = (fS + fE) / 2;
  const look: Look = p.roof === 0 ? { layer: "roof_metal", tint: METAL_TINT, colour: METAL_COL, wear: 0.4, kind: "rust", streaks: true } : { layer: "roof_shingle", tint: SHINGLE_TINT, colour: SHINGLE_COL, wear: 0.22, kind: "moss" };
  for (const sg of [-1, 1] as const) {
    const ym = roof.top(0, mid);
    const yE = roof.top(sg * so2, mid);
    const yr0 = roof.top(0, fS);
    const yr1 = roof.top(0, fE);
    const ye0 = roof.top(sg * so2, fS);
    const ye1 = roof.top(sg * so2, fE);
    void ym;
    void yE;
    c.slope([[sg * so2, fS, ye0], [sg * so2, fE, ye1], [0, fE, yr1 - p.sag * 0.35], [0, fS, yr0 - 0]], [sg * 0.6, 0, 1], look, [sg * so2, fS, ye0], [sg * so2, fE, ye1], [0, fS, yr0]);
  }
  // Gable ends under the overhang, from the eave to the roof, are the walls above; the roof's underside as one dark quad each.
  // The stovepipe: a four-sided post.
  if (p.stovepipe) {
    const sg = p.windowSide;
    const s0 = sg * 0.9;
    const f0s = -hd * 0.35;
    const yTop = roof.top(s0, f0s);
    const h = 0.075;
    const y0 = yTop - SLAB;
    const y1 = yTop + 1.2;
    const corners: [number, number][] = [[s0 - h, f0s - h], [s0 + h, f0s - h], [s0 + h, f0s + h], [s0 - h, f0s + h]];
    for (let k = 0; k < 4; k++) {
      const a = corners[k] as [number, number];
      const b = corners[(k + 1) % 4] as [number, number];
      c.face([[a[0], a[1], y0], [b[0], b[1], y0], [b[0], b[1], y1], [a[0], a[1], y1]], [b[1] - a[1], -(b[0] - a[0]), 0], { layer: "rust", tint: RUST_TINT, colour: RUST_COL, wear: 0.2, kind: "rust" });
    }
  }
  // What stands on the ground by the door and along the side, as blocks the size of what they are.
  if (p.woodpile) {
    const sgw = -p.windowSide;
    const s0 = sgw * (hw + DECK_OUT + 0.08);
    const s1 = sgw * (hw + DECK_OUT + 0.5);
    const fa2 = -hd + 1.0;
    const fb2 = fa2 + 1.5;
    const g = c.groundMean(Math.min(s0, s1), fa2, Math.max(s0, s1), fb2);
    const gl = c.groundLow(Math.min(s0, s1), fa2, Math.max(s0, s1), fb2);
    const top = Math.max(g, gl + 0.1) + 0.9;
    c.face([[s1, fa2, gl - 0.12], [s1, fb2, gl - 0.12], [s1, fb2, top], [s1, fa2, top]], [sgw, 0, 0], { layer: "planks_weathered", tint: [1.5, 1.3, 1.1], colour: LOG_COL });
    c.face([[Math.min(s0, s1), fa2, top], [Math.max(s0, s1), fa2, top], [Math.max(s0, s1), fb2, top], [Math.min(s0, s1), fb2, top]], [0, 0, 1], LOG_COL);
    c.face([[Math.min(s0, s1), fb2, gl - 0.12], [Math.max(s0, s1), fb2, gl - 0.12], [Math.max(s0, s1), fb2, top], [Math.min(s0, s1), fb2, top]], [0, 1, 0], LOG_COL);
  }
  // The steps: a ramp, and a block under it down to where the near form's treads go (its two sides and its foot).
  const fe = fb;
  const g0 = c.groundLow(-STEP_W / 2, fe, STEP_W / 2, fe + TREAD);
  const drop = Math.max(0.05, f0 - g0);
  const n = Math.min(12, Math.max(2, Math.ceil(drop / RISE - 1e-9)));
  const rise = drop / n;
  const run = n * TREAD;
  let lowAll = Infinity;
  for (let k = 1; k <= n; k++) {
    const yTop = f0 - k * rise;
    lowAll = Math.min(lowAll, Math.min(c.groundLow(-STEP_W / 2, fe + (k - 1) * TREAD, STEP_W / 2, fe + k * TREAD), yTop - 0.05) - 0.15);
  }
  const wood = deckLook(920);
  c.face([[-STEP_W / 2, fe, f0], [STEP_W / 2, fe, f0], [STEP_W / 2, fe + run, f0 - drop], [-STEP_W / 2, fe + run, f0 - drop]], [0, 0.4, 1], wood);
  c.face([[-STEP_W / 2, fe + run, lowAll], [STEP_W / 2, fe + run, lowAll], [STEP_W / 2, fe + run, f0 - drop], [-STEP_W / 2, fe + run, f0 - drop]], [0, 1, 0], trim(c, 921));
  c.face([[STEP_W / 2, fe, lowAll], [STEP_W / 2, fe + run, lowAll], [STEP_W / 2, fe + run, f0 - drop], [STEP_W / 2, fe, f0]], [1, 0, 0], trim(c, 922));
  c.face([[-STEP_W / 2, fe + run, lowAll], [-STEP_W / 2, fe, lowAll], [-STEP_W / 2, fe, f0], [-STEP_W / 2, fe + run, f0 - drop]], [-1, 0, 0], trim(c, 923));
  void so2;
}

// ---------------------------------------------------------------------------------------------------------------- entry points

/** One cabin's arrays at a level of detail, in slices (the scheduler's discipline: a slice of the work, then a yield). */
export function* cabinSlices(plan: CabinPlan, lod: CabinLod): Slices<{ solid: MeshArrays | null }> {
  const m = new MeshBuilder();
  const c = new Cx(m, plan);
  const roof = new Roof(c);
  if (lod === 1) {
    far(c, roof);
    return { solid: m.vertices > 0 ? m.take() : null };
  }
  stands(c);
  if (sliceDue()) yield;
  walls(c, roof);
  if (sliceDue()) yield;
  roofOf(c, roof);
  porchPosts(c, roof);
  stovepipe(c, roof);
  if (sliceDue()) yield;
  woodpile(c);
  chair(c);
  barrel(c);
  return { solid: m.vertices > 0 ? m.take() : null };
}

/** One cabin's arrays, built at once. */
export function cabinArrays(plan: CabinPlan, lod: CabinLod): { solid: MeshArrays | null } {
  const it = cabinSlices(plan, lod);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}
