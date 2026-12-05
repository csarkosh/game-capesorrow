/**
 * A forest camp drawn (`sim/forest/camp.ts` is where it stands and what it holds): one cell's camp at two levels of detail, a pure function of its plan, in the one standing layer, as `cabinGeometry.ts` builds a cabin.
 * Nothing registers it yet.
 *
 * An abandoned camp, years or days after. Faded nylon and canvas, cold ash, leaf litter, and ordinary things left: a flap open, a chair on its side, a chair turned to face the trees, a sleeping bag half out of a tent.
 * Never a bottle, a can, a weapon, an axe, a bone, blood, a doll, a body's shape, a symbol, a mark, a letter or a number, a light. A lantern is an unlit object.
 *
 * **Fabric** wears the town's `stucco` layer (a paintable plaster: the flattest, finest-grained layer the town has, so the fabric takes its own colour and no print), a band of the `mud` layer along the lower edge of
 * every tent for leaf litter, and grime worn in toward the ground.
 *
 * Every thing's base follows the ground under it: a block's bottom corners, a stone's and a stump's ring, a leg's foot, are each at the ground under them less 3 cm, so on the steepest allowed ground (0.22) nothing floats
 * and nothing is buried; a pole, a stone and a tent peg's line go in on purpose (a pole 10 cm, a stone 12 cm).
 *
 * The far level is the same camp as boxes and quads: each standing tent a prism (a wedge for the fallen end), the collapsed tent and the tarp one quad each, the fire ring a low dark box, logs, and the things that stand
 * apart from the fire as low boxes, so that nothing of the near form stands a metre from it. Under 120 vertices.
 */
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { FIRE_RADIUS, LINE_POLE, LOG_LENGTH, LOG_THICK, TARP_DEEP, TARP_POLE, TARP_WIDE, type CampPlan, type CampTent, type CampThing } from "../../sim/forest/camp.js";
import { MeshBuilder, hash01, type MeshArrays, type Rgb, type Vec3 } from "../town/meshBuilder.js";
import { GRAVEL_LIFT } from "../town/padGeometry.js";
import type { Fx, UvFrame } from "../town/townSurface.js";
import { shifted, surfaceOf, unit, type Look } from "./cabinGeometry.js";

export type CampLod = 0 | 1;
export type { MeshArrays };

// ---- Colours.
const FABRIC: readonly Rgb[] = [[0.30, 0.33, 0.20], [0.55, 0.33, 0.17], [0.30, 0.36, 0.42]];
const DARK: Rgb = [0.018, 0.016, 0.014];
const LITTER: Rgb = [0.2, 0.15, 0.09];
const FLOOR: Rgb = [0.12, 0.11, 0.09];
const ASH: Rgb = [0.34, 0.33, 0.32];
const CHAR: Rgb = [0.05, 0.04, 0.035];
const CHAR_END: Rgb = [0.11, 0.1, 0.09];
const BARK: Rgb = [0.22, 0.17, 0.12];
const PALE: Rgb = [0.5, 0.42, 0.3];
const STONE: Rgb = [0.3, 0.29, 0.26];
const STEEL: Rgb = [0.2, 0.21, 0.22];
const RUSTY: Rgb = [0.34, 0.19, 0.1];
const ROPE: Rgb = [0.34, 0.3, 0.22];
const TARP: Rgb = [0.28, 0.33, 0.38];
const COOLER: Rgb = [0.62, 0.62, 0.6];
const LID: Rgb = [0.18, 0.26, 0.4];
const TOWEL: Rgb = [0.62, 0.58, 0.48];

const SINK = 0.03;
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/**
 * Why fabric came out white: `stucco` is a paintable layer, so the material multiplies its picture by `PAINT_GAIN` (2, which assumes the picture's mean is 0.5) and by the tint, but the stucco picture's real mean is 0.734,
 * so a tint equal to the colour lands 1.47 times too bright (and the sun and the sky lift it on). A tint of the colour times `CLOTH` (0.5 / 0.734, and 0.8 more for dirt and age) lands the fabric at 0.8 of the plan's colour.
 */
const CLOTH = (0.5 / 0.734) * 0.8;
const clothTint = (rgb: Rgb): Rgb => [rgb[0] * CLOTH, rgb[1] * CLOTH, rgb[2] * CLOTH];
const fabricLook = (rgb: Rgb, id: number, y0: number, h: number): Look => ({
  layer: "stucco",
  tint: clothTint(rgb),
  colour: rgb,
  wear: (p: Vec3): number => 0.08 + 0.5 * clamp01(1 - (p[1] - y0) / h),
  kind: "grime",
  wear2: 0.1,
  kind2: "moss",
  shift: 2 * hash01(id, 5),
});
const litterLook = (id: number): Look => ({ layer: "mud", tint: [0.95, 0.85, 0.72], colour: LITTER, wear: 0.2, kind: "leaf", shift: 2 * hash01(id, 6) });
const steelLook = (rgb: Rgb, id: number): Look => ({ layer: "metal_aged", tint: [rgb[0] * 5, rgb[1] * 5, rgb[2] * 5], colour: rgb, wear: 0.35, kind: "rust", shift: 2 * hash01(id, 8) });
const stoneLook = (id: number): Look => {
  const v = 0.8 + 0.3 * hash01(id, 41);
  return { layer: "stone", tint: [3.4 * v, 3.4 * v, 3.3 * v], colour: [STONE[0] * v, STONE[1] * v, STONE[2] * v], wear: 0.3, kind: "moss", shift: 2 * hash01(id, 42) };
};
const ashLook = (id: number): Look => ({ layer: "gravel", tint: [0.9, 0.9, 0.9], colour: ASH, wear: 0.1, kind: "grime", shift: 2 * hash01(id, 9) });

/** The camp's frame and what it draws into. */
class Cx {
  constructor(readonly m: MeshBuilder, readonly p: CampPlan) {}
  /** The world point of the camp's point `(s, f)` at height `y`. */
  w(s: number, f: number, y: number): Vec3 {
    return [this.p.x - this.p.fz * s + this.p.fx * f, y, this.p.z + this.p.fx * s + this.p.fz * f];
  }
  g(x: number, z: number): number {
    return elevationSampleAt(this.p.seed, x, z).h;
  }
  /** A face from world corners, its outward world direction and its look. */
  face(pts: readonly Vec3[], hint: Vec3, look: Look | Rgb, fx?: Fx): void {
    if (Array.isArray(look)) {
      this.m.poly(pts, hint, look as Rgb, undefined, fx);
      return;
    }
    const lk = look as Look;
    const o = pts[0] as Vec3;
    let frame: UvFrame;
    if (Math.abs(hint[1]) > 0.7 * Math.hypot(hint[0], hint[1], hint[2])) frame = { origin: shifted(o, [1, 0, 0], lk.shift ?? 0), u: [1, 0, 0], v: [0, 0, 1] };
    else {
      const t = unit([-hint[2], 0, hint[0]]);
      frame = lk.turned === true ? { origin: shifted(o, t, lk.shift ?? 0), u: [0, 1, 0], v: t } : { origin: shifted(o, t, lk.shift ?? 0), u: t, v: [0, 1, 0] };
    }
    this.m.poly(pts, hint, lk.colour, surfaceOf(lk, frame), fx);
  }

  /**
   * A box with its centre `(cx, cz)`, its long axis `(ux, uz)`, half sizes along it and across it, from `y0` to `y1` over the ground under its centre. Where `touch`, each bottom corner is at the ground under
   * it (less 3 cm); otherwise the bottom is level. Four sides and a top.
   */
  box(cx: number, cz: number, ux: number, uz: number, hu: number, hv: number, y0: number, y1: number, touch: boolean, look: Look | Rgb, topLook?: Look | Rgb): void {
    const g0 = this.g(cx, cz);
    const corner = (su: number, sv: number): [number, number] => [cx + ux * hu * su - uz * hv * sv, cz + uz * hu * su + ux * hv * sv];
    const cs = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)] as const;
    const hints: Vec3[] = [[uz, 0, -ux], [ux, 0, uz], [-uz, 0, ux], [-ux, 0, -uz]];
    const bottom = (q: readonly [number, number]): number => (touch ? this.g(q[0], q[1]) - SINK : g0 + y0);
    // A box that rests on the ground has its top at `y1` over the ground under its middle, but never lower than 5 cm over its own corner's foot (a slab lying on a slope).
    const tops = cs.map((q) => Math.max(g0 + y1, bottom(q) + 0.05));
    for (let k = 0; k < 4; k++) {
      const a = cs[k] as [number, number];
      const b = cs[(k + 1) % 4] as [number, number];
      this.face([[a[0], bottom(a), a[1]], [b[0], bottom(b), b[1]], [b[0], tops[(k + 1) % 4] as number, b[1]], [a[0], tops[k] as number, a[1]]], hints[k] as Vec3, look);
    }
    this.face(cs.map((q, k): Vec3 => [q[0], tops[k] as number, q[1]]), [0, 1, 0], topLook ?? look);
  }

  /** A ring of `n` sides about `(cx, cz)`: base at the ground under each vertex (less `sink`), top flat at `top`, radius `r0` at the foot and `r1` at the top, turned by `rot` radians, each vertex's radius varied by `vary` (a share). */
  lump(cx: number, cz: number, n: number, r0: number, r1: number, rot: number, top: number, sink: number, vary: number, id: number, look: Look | Rgb, topLook: Look | Rgb): void {
    const at = (k: number, r: number, j: number): [number, number] => {
      const a = rot + (k / n) * Math.PI * 2;
      const rr = r * (1 + vary * (hash01(id, 100 + (k % n)) * 2 - 1)) * (j === 0 ? 1 : 1);
      return [cx + Math.cos(a) * rr, cz + Math.sin(a) * rr];
    };
    for (let k = 0; k < n; k++) {
      const a0 = at(k, r0, 0);
      const a1 = at(k + 1, r0, 0);
      const t0 = at(k, r1, 1);
      const t1 = at(k + 1, r1, 1);
      const mx = (a0[0] + a1[0]) / 2 - cx;
      const mz = (a0[1] + a1[1]) / 2 - cz;
      this.face([[a0[0], this.g(a0[0], a0[1]) - sink, a0[1]], [a1[0], this.g(a1[0], a1[1]) - sink, a1[1]], [t1[0], top, t1[1]], [t0[0], top, t0[1]]], [mx, 0, mz], look);
    }
    this.face(Array.from({ length: n }, (_, k): Vec3 => {
      const q = at(k, r1, 1);
      return [q[0], top, q[1]];
    }), [0, 1, 0], topLook);
  }
}

// ---------------------------------------------------------------------------------------------------------------- the fire

function fire(c: Cx): void {
  const { p, m } = c;
  const f = p.fire;
  const fc = c.w(f.s, f.f, 0);
  const g0 = c.g(fc[0], fc[2]);
  // The stones: squat, irregular, six-sided, 0.2 to 0.3 m across, sunk 12 cm.
  for (let k = 0; k < f.stones; k++) {
    const a = ((k + 0.3 * (hash01(p.hash, 600 + k) - 0.5)) / f.stones) * Math.PI * 2;
    const sx = fc[0] + Math.cos(a) * FIRE_RADIUS;
    const sz = fc[2] + Math.sin(a) * FIRE_RADIUS;
    const gs = c.g(sx, sz);
    const rb = 0.1 + 0.05 * hash01(p.hash, 620 + k);
    const hh = 0.12 + 0.07 * hash01(p.hash, 640 + k);
    c.lump(sx, sz, 6, rb, rb * 0.78, hash01(p.hash, 660 + k) * 6.28, gs + hh, 0.12, 0.18, p.hash + k, stoneLook(p.hash + k), stoneLook(p.hash + 50 + k));
  }
  // Ash: a disc inside the ring, grey and cold, following the ground.
  const ring = 10;
  const pts: Vec3[] = [];
  for (let k = 0; k < ring; k++) {
    const a = (k / ring) * Math.PI * 2;
    const x = fc[0] + Math.cos(a) * (FIRE_RADIUS - 0.17);
    const z = fc[2] + Math.sin(a) * (FIRE_RADIUS - 0.17);
    pts.push([x, c.g(x, z) + 0.02, z]);
  }
  c.face(pts, [0, 1, 0], ashLook(p.hash));
  // Charred log ends lying in the ash, three or four.
  const logs = 3 + (p.hash & 1);
  for (let k = 0; k < logs; k++) {
    const a = (k / logs) * Math.PI * 2 + 0.8 * hash01(p.hash, 700 + k);
    const len = 0.22 + 0.1 * hash01(p.hash, 720 + k);
    const cx = fc[0] + Math.cos(a) * 0.12;
    const cz = fc[2] + Math.sin(a) * 0.12;
    const dx = Math.cos(a + 1.1 + 0.6 * hash01(p.hash, 740 + k));
    const dz = Math.sin(a + 1.1 + 0.6 * hash01(p.hash, 740 + k));
    const y = c.g(cx, cz) + 0.075;
    m.prism([cx - dx * len, y + 0.01 * k, cz - dz * len], [cx + dx * len, y + 0.012 * k + 0.02, cz + dz * len], 0.05, 6, CHAR, CHAR_END);
  }
  // The grate (a rusted grid of bars on four legs) and the pot.
  const top = g0 + 0.26;
  if (f.grate) {
    const h = 0.42;
    for (const [sa, sb] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const x = fc[0] + sa * h;
      const z = fc[2] + sb * h;
      m.prism([x, c.g(x, z) - 0.04, z], [x, top, z], 0.014, 4, RUSTY, null);
    }
    for (let k = 0; k < 6; k++) {
      const o = -0.4 + k * 0.16;
      m.prism([fc[0] - h - 0.03, top, fc[2] + o], [fc[0] + h + 0.03, top, fc[2] + o], 0.011, 4, RUSTY, null);
    }
    m.prism([fc[0] - h, top + 0.02, fc[2] - h - 0.02], [fc[0] - h, top + 0.02, fc[2] + h + 0.02], 0.012, 4, RUSTY, null);
    m.prism([fc[0] + h, top + 0.02, fc[2] - h - 0.02], [fc[0] + h, top + 0.02, fc[2] + h + 0.02], 0.012, 4, RUSTY, null);
  }
  if (f.pot) {
    const base = f.grate ? top + 0.03 : g0 + 0.03;
    const px = fc[0] + (f.grate ? 0.1 : 0.04);
    const pz = fc[2] - 0.05;
    const pot: Rgb = [0.07, 0.07, 0.07];
    // A dark eight-sided vessel (a flat base, a slightly wider body), its mouth dark inside, and a bail handle over it.
    const r = 0.14;
    const n = 8;
    const ringAt = (rr: number, y: number): Vec3[] => Array.from({ length: n }, (_, k): Vec3 => [px + Math.cos((k / n) * Math.PI * 2) * rr, y, pz + Math.sin((k / n) * Math.PI * 2) * rr]);
    const lo = ringAt(r * 0.88, base);
    const hi = ringAt(r, base + 0.2);
    for (let k = 0; k < n; k++) {
      const a = lo[k] as Vec3;
      const b = lo[(k + 1) % n] as Vec3;
      const a2 = hi[k] as Vec3;
      const b2 = hi[(k + 1) % n] as Vec3;
      c.face([a, b, b2, a2], [(a[0] + b[0]) / 2 - px, 0, (a[2] + b[2]) / 2 - pz], pot);
    }
    c.face(hi, [0, 1, 0], [0.03, 0.03, 0.03]);
    const bail: Vec3[] = [[px - r, base + 0.19, pz], [px - r * 0.75, base + 0.3, pz], [px, base + 0.35, pz], [px + r * 0.75, base + 0.3, pz], [px + r, base + 0.19, pz]];
    for (let k = 0; k + 1 < bail.length; k++) m.prism(bail[k] as Vec3, bail[k + 1] as Vec3, 0.007, 4, [0.09, 0.09, 0.09], null);
  }
}

// ---------------------------------------------------------------------------------------------------------------- tents

function tentBits(c: Cx, t: CampTent) {
  const cc = c.w(t.s, t.f, 0);
  const ux = t.ax;
  const uz = t.az;
  const vx = -uz;
  const vz = ux;
  const pt = (a: number, b: number): [number, number] => [cc[0] + ux * a + vx * b, cc[2] + uz * a + vz * b];
  return { cx: cc[0], cz: cc[2], ux, uz, vx, vz, l: t.length / 2, w: t.width / 2, pt };
}

/** A ridge tent in state 0, 1 or 3. */
function ridgeTent(c: Cx, t: CampTent, id: number): void {
  const { m } = c;
  const { ux, uz, vx, vz, l, w, pt } = tentBits(c, t);
  const H = t.height;
  const rgb = FABRIC[t.colour] as Rgb;
  const N = 3;
  const g0 = c.g(...pt(0, 0));
  const fab = fabricLook(rgb, id, g0, H);
  const lit = litterLook(id);
  /** The ridge's height over its own ground at the fraction `tk` of the way from the door end (+axis) to the far end. */
  const rise = (tk: number): number => (t.state === 3 ? H + (0.35 - H) * tk - 0.12 * 4 * tk * (1 - tk) : H);
  const base = (tk: number, sv: number): Vec3 => {
    const q = pt(l * (1 - 2 * tk), sv * w);
    return [q[0], c.g(q[0], q[1]) - SINK, q[1]];
  };
  const ridge = (tk: number): Vec3 => {
    const q = pt(l * (1 - 2 * tk), 0);
    return [q[0], c.g(q[0], q[1]) + rise(tk), q[1]];
  };
  const lerp = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  // The two sloped sides, each in a litter band along the foot and the fabric above.
  for (const sv of [-1, 1] as const) {
    const out: Vec3 = [vx * sv * H, w, vz * sv * H];
    for (let k = 0; k < N; k++) {
      const b0 = base(k / N, sv);
      const b1 = base((k + 1) / N, sv);
      const r0 = ridge(k / N);
      const r1 = ridge((k + 1) / N);
      const m0 = lerp(b0, r0, 0.22);
      const m1 = lerp(b1, r1, 0.22);
      c.face([b0, b1, m1, m0], out, lit);
      c.face([m0, m1, r1, r0], out, fab);
    }
  }
  // The ends: a litter trapezoid along the foot and a fabric triangle over it (the open door end, with its flap, shows the dark inside).
  for (const [tk, sg] of [[0, 1], [1, -1]] as const) {
    const bl = base(tk, -1);
    const br = base(tk, 1);
    const rr = ridge(tk);
    const ml = lerp(bl, rr, 0.22);
    const mr = lerp(br, rr, 0.22);
    const out: Vec3 = [ux * sg, 0, uz * sg];
    if (tk === 0 && t.state === 1) c.face([bl, br, rr], out, DARK);
    else {
      c.face([bl, br, mr, ml], out, lit);
      c.face([ml, mr, rr], out, fab);
    }
  }
  // The floor, 2 cm over the ground at each corner.
  const cs = [pt(-l, -w), pt(l, -w), pt(l, w), pt(-l, w)] as const;
  c.face(cs.map((q): Vec3 => [q[0], c.g(q[0], q[1]) + 0.02, q[1]]), [0, 1, 0], FLOOR);
  // Poles at the standing ends, and guy lines from the ends' tops to pegs on the ground.
  const ends: readonly number[] = t.state === 3 ? [0] : [0, 1];
  for (const tk of ends) {
    const sg = tk === 0 ? 1 : -1;
    const r = ridge(tk);
    const q = pt(sg * (l + 0.03), 0);
    m.prism([q[0], c.g(q[0], q[1]) - 0.02, q[1]], [q[0], r[1] + 0.03, q[1]], 0.016, 4, [0.2, 0.2, 0.18], null);
  }
  for (const tk of [0, 1]) {
    const sg = tk === 0 ? 1 : -1;
    const r = ridge(tk);
    for (const sv of [-1, 1]) {
      const q = pt(sg * (l + 0.8), sv * 0.5);
      m.prism([r[0], r[1] - 0.06, r[2]], [q[0], c.g(q[0], q[1]) + 0.02, q[1]], 0.01, 3, ROPE, null);
    }
  }
  // The end pole that is down: lying on the ground beside the far end.
  if (t.state === 3) {
    const a = pt(-l - 0.15, 0.55);
    const b = pt(-l - 0.9, 0.4);
    m.prism([a[0], c.g(a[0], a[1]) + 0.03, a[1]], [b[0], c.g(b[0], b[1]) + 0.03, b[1]], 0.016, 4, [0.2, 0.2, 0.18], null);
  }
  // State 1: the door's two flap halves folded back against the sides, 4 cm off the fabric.
  if (t.state === 1) {
    for (const sv of [-1, 1] as const) {
      const A = base(0, sv);
      const B = ridge(0);
      const q = pt(l, 0);
      const C: Vec3 = [q[0], c.g(q[0], q[1]), q[1]];
      const ab: Vec3 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
      const ab2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
      const kk = ((C[0] - A[0]) * ab[0] + (C[1] - A[1]) * ab[1] + (C[2] - A[2]) * ab[2]) / ab2;
      const F: Vec3 = [A[0] + ab[0] * kk, A[1] + ab[1] * kk, A[2] + ab[2] * kk];
      const d = Math.hypot(C[0] - F[0], C[1] - F[1], C[2] - F[2]);
      const abh = unit(ab);
      const back: Vec3 = [-ux, 0, -uz];
      const dp = back[0] * abh[0] + back[1] * abh[1] + back[2] * abh[2];
      const e = unit([back[0] - abh[0] * dp, back[1] - abh[1] * dp, back[2] - abh[2] * dp]);
      const Cp: Vec3 = [F[0] + e[0] * d, F[1] + e[1] * d, F[2] + e[2] * d];
      const n = unit([vx * sv * H, w, vz * sv * H]);
      const off = (a: Vec3): Vec3 => [a[0] + n[0] * 0.04, a[1] + n[1] * 0.04, a[2] + n[2] * 0.04];
      c.face([off(A), off(B), off(Cp)], n, fab, { back: true });
    }
  }
}

/** The dome tent, collapsed: one sheet over a 7 x 7 grid on a round, irregular outline, rising to lumps where its two bent poles hold it up, with a couple of sharp folds; smooth-shaded so that the light shows the rumple. */
function fallenTent(c: Cx, t: CampTent, id: number): void {
  const { m } = c;
  const { l, pt } = tentBits(c, t);
  const rgb = FABRIC[t.colour] as Rgb;
  const litter = clothTint(LITTER);
  const NS = 7;
  // Heights over the ground at (a, b) in -1..1: the rim at 4 cm, a low rumple, a lump along each of two bent poles (one along a at b = 0.2, one along b at a = -0.2), and two folds.
  const pole1 = 0.25 + 0.2 * hash01(id, 31);
  const pole2 = 0.25 + 0.2 * hash01(id, 32);
  const fold1 = -0.6 + 1.2 * hash01(id, 33);
  const fold2 = -0.6 + 1.2 * hash01(id, 34);
  const hgt = (a: number, b: number): number => {
    const r = Math.min(1, Math.hypot(a, b));
    const env = Math.max(0, 1 - r * r);
    const lump = (d: number, top: number): number => top * Math.pow(Math.max(0, 1 - d / 0.45), 1.5);
    const ia = Math.round((a + 1) * 3);
    const ib = Math.round((b + 1) * 3);
    let h = 0.04 + 0.1 * hash01(id, 10 + ia * 8 + ib) * env + env * (lump(Math.abs(b - 0.2), pole1) + lump(Math.abs(a + 0.2), pole2));
    // A fold: a crease across the sheet, a sharp dip.
    h -= 0.07 * Math.max(0, 1 - Math.abs(a - fold1) / 0.09) * env;
    h -= 0.06 * Math.max(0, 1 - Math.abs(b - fold2) / 0.09) * env;
    // Over the bag that lies out from the door end, the cloth is drawn over it: 9 cm, 4 cm over the bag's top.
    const over = Math.min(1, Math.max(0, (a - 0.05) / 0.2)) * Math.min(1, Math.max(0, (0.6 - Math.abs(b)) / 0.15));
    return Math.min(0.46, Math.max(0.04, h, 0.09 * over));
  };
  // The outline: the square mapped toward a disc (which pulls each corner in by about 0.55 m), the rim's radius varied by hash.
  const at = (ia: number, ib: number): Vec3 => {
    const a = -1 + (2 * ia) / (NS - 1);
    const b = -1 + (2 * ib) / (NS - 1);
    const dx = a * Math.sqrt(1 - (b * b) / 2);
    const dz = b * Math.sqrt(1 - (a * a) / 2);
    let x = 0.65 * dx + 0.35 * a;
    let z = 0.65 * dz + 0.35 * b;
    const rim = Math.max(Math.abs(a), Math.abs(b)) > 0.99 ? 1 : 0;
    const k = 1 + rim * 0.18 * (hash01(id, 40 + ia * 8 + ib) * 2 - 1);
    x *= k;
    z *= k;
    const q = pt(x * l, z * l);
    return [q[0], c.g(q[0], q[1]) + hgt(a, b), q[1]];
  };
  const rows: Vec3[][] = [];
  for (let ia = 0; ia < NS; ia++) {
    const row: Vec3[] = [];
    for (let ib = 0; ib < NS; ib++) row.push(at(ia, ib));
    rows.push(row);
  }
  const rimAt = (i: number, j: number): boolean => i === 0 || j === 0 || i === NS - 1 || j === NS - 1;
  const mid = pt(0, 0);
  m.grid(rows, [mid[0], c.g(mid[0], mid[1]) - 1, mid[1]], {
    colour: (i, j) => (rimAt(i, j) ? ([LITTER[0] * 1.2 + rgb[0] * 0.5, LITTER[1] * 1.2 + rgb[1] * 0.5, LITTER[2] * 1.2 + rgb[2] * 0.5] as Rgb) : rgb),
    tint: (i, j) => (rimAt(i, j) ? ([litter[0] * 0.5 + clothTint(rgb)[0] * 0.5, litter[1] * 0.5 + clothTint(rgb)[1] * 0.5, litter[2] * 0.5 + clothTint(rgb)[2] * 0.5] as Rgb) : clothTint(rgb)),
    layer: "stucco",
    uv: (i, j) => [((rows[i] as Vec3[])[j] as Vec3)[0], ((rows[i] as Vec3[])[j] as Vec3)[2]],
    wear: (i, j) => [rimAt(i, j) ? 0.5 : 0.25, "grime"],
    wear2: () => [0.15, "leaf"],
  });
  // Two bent pole arcs, half out of the fabric: under it across the middle, out on it at both ends.
  const pole: Rgb = [0.2, 0.2, 0.18];
  const arc = (f: (u: number) => readonly [number, number]): void => {
    const us = [-1.15, -0.8, -0.4, 0, 0.4, 0.8, 1.15];
    const pts = us.map((u): Vec3 => {
      const [a, b] = f(u);
      const q = pt(a * l, b * l);
      const inside = Math.hypot(a, b) < 0.75;
      return [q[0], c.g(q[0], q[1]) + hgt(Math.max(-1, Math.min(1, a)), Math.max(-1, Math.min(1, b))) + (inside ? -0.02 : 0.035), q[1]];
    });
    for (let k = 0; k + 1 < pts.length; k++) m.prism(pts[k] as Vec3, pts[k + 1] as Vec3, 0.014, 4, pole, null);
  };
  arc((u) => [u, 0.2 + 0.05 * u]);
  arc((u) => [-0.2 - 0.05 * u, u]);
}

/**
 * A flat, empty sleeping bag lying half out of the door end: 1.9 m long, 0.7 wide, at most 5 cm thick over the ground with rounded long edges (a three-step profile), four shallow grooves across it, its top end folded open
 * (a 25 cm flap of lining laid back over it), and lying a little crooked (the triple (20, 99, 101), about 11 degrees, a side by hash). Follows the ground at every vertex.
 */
function sleepingBag(c: Cx, t: CampTent, cu: number, id: number): void {
  const { m } = c;
  const { ux, uz, vx, vz, cx, cz } = tentBits(c, t);
  const pick = hash01(c.p.hash, 90) < 0.5 ? ([0.36, 0.1, 0.1] as Rgb) : ([0.1, 0.14, 0.3] as Rgb);
  const sg = hash01(c.p.hash, 91) < 0.5 ? -1 : 1;
  // The bag's axes: the tent's axis turned by the triple.
  const cs = 99 / 101;
  const sn = (sg * 20) / 101;
  const bx = ux * cs + vx * sn;
  const bz = uz * cs + vz * sn;
  const wx = -bz;
  const wz = bx;
  const ox = cx + ux * cu;
  const oz = cz + uz * cu;
  const HW = 0.35;
  // Rows along the bag (position, share of the thickness): a rounded foot end, four grooves, a rounded head end where the flap folds back.
  const seams = [1, 2, 3, 4].map((k) => -0.95 + (1.65 * k) / 5);
  const R: [number, number][] = [[-0.95, 0], [-0.93, 0.6], [-0.89, 1]];
  for (const s of seams) R.push([s - 0.04, 1], [s, 0.72], [s + 0.04, 1]);
  R.push([0.66, 1], [0.69, 0.6], [0.7, 0.2]);
  const COLS: [number, number][] = [[-HW, 0], [-HW + 0.02, 0.035], [-HW + 0.06, 0.05], [0, 0.05], [HW - 0.06, 0.05], [HW - 0.02, 0.035], [HW, 0]];
  const pos = (a: number, b: number): [number, number] => [ox + bx * a + wx * b, oz + bz * a + wz * b];
  const rows: Vec3[][] = R.map(([a, f]) => COLS.map(([b, h]): Vec3 => {
    const q = pos(a, b);
    return [q[0], c.g(q[0], q[1]) + h * f, q[1]];
  }));
  const mid = pos(0, 0);
  const tint = clothTint(pick);
  const segOf = (i: number): number => seams.filter((s) => (R[i] as [number, number])[0] > s + 0.01).length;
  m.grid(rows, [mid[0], c.g(mid[0], mid[1]) - 1, mid[1]], {
    colour: (i) => scaled3(pick, segOf(i) % 2 === 0 ? 1 : 0.88),
    tint: (i) => scaled3(tint, segOf(i) % 2 === 0 ? 1 : 0.88),
    layer: "stucco",
    uv: (i, j) => [(R[i] as [number, number])[0], (COLS[j] as [number, number])[0]],
    wear: () => [0.3, "grime"],
    wear2: () => [0.12, "leaf"],
  });
  // The folded-back flap: lining, 2.5 cm over the bag's top, from the head end back 25 cm.
  const FR: [number, number][] = [[0.72, 0.045], [0.69, 0.07], [0.62, 0.075], [0.47, 0.075]];
  const FC = [-0.3, 0, 0.3];
  const frows: Vec3[][] = FR.map(([a, h]) => FC.map((b): Vec3 => {
    const q = pos(a, b);
    return [q[0], c.g(q[0], q[1]) + h, q[1]];
  }));
  const lining: Rgb = [0.5, 0.5, 0.46];
  m.grid(frows, [mid[0], c.g(mid[0], mid[1]) - 1, mid[1]], { colour: lining, tint: clothTint(lining), layer: "stucco", uv: (i, j) => [(FR[i] as [number, number])[0], (FC[j] as number)], wear: () => [0.3, "grime"] });
  void id;
}

const scaled3 = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];

// ---------------------------------------------------------------------------------------------------------------- the trodden ground

/**
 * A patch of trodden earth in the flat layer, as the foot paths' strips are laid (`pathGeometry.ts`: the mud layer, the path's lift, each vertex at the ground's own height): an irregular blob of 16 rim stations whose radius
 * runs from `rMin` to `rMax` by hash, with a middle ring and a centre fan, darker toward the middle. `step` raises it a few millimetres over a patch laid before it, so that two that meet are not one depth.
 */
function patch(c: Cx, b: MeshBuilder, x: number, z: number, rMin: number, rMax: number, id: number, step: number): void {
  const N = 16;
  const R = Array.from({ length: N }, (_, k) => rMin + (rMax - rMin) * hash01(id, k));
  const shade = [0.7, 0.88, 1];
  const rows: Vec3[][] = [0, 1, 2].map((ring) => Array.from({ length: N + 1 }, (_, j): Vec3 => {
    const a = ((j % N) / N) * Math.PI * 2;
    const r = ring === 0 ? 0 : (ring === 1 ? 0.55 : 1) * (R[j % N] as number);
    const px = x + Math.cos(a) * r;
    const pz = z + Math.sin(a) * r;
    return [px, c.g(px, pz) + GRAVEL_LIFT + step, pz];
  }));
  b.grid(rows, [x, c.g(x, z) - 20, z], {
    colour: (i, j) => {
      const v = (shade[i] as number) * (0.92 + 0.16 * hash01(id, 40 + (j % N)));
      return [0.62 * 0.67 * v, 0.55 * 0.67 * v, 0.42 * 0.67 * v];
    },
    layer: "mud",
    uv: (i, j) => [(rows[i] as Vec3[])[j]?.[0] ?? 0, (rows[i] as Vec3[])[j]?.[2] ?? 0],
  });
}

/** The camp's trodden ground: round the fire ring (2.2 to 3.2 m), at each standing tent's door and under the tarp (1.0 to 1.4 m). */
function ground(c: Cx): MeshArrays | null {
  const p = c.p;
  const b = new MeshBuilder();
  const f = c.w(p.fire.s, p.fire.f, 0);
  patch(c, b, f[0], f[2], 2.2, 3.2, p.hash + 7001, 0);
  let k = 1;
  for (const t of p.tents) {
    if (t.state === 2) continue;
    const { cx, cz, ux, uz, l } = tentBits(c, t);
    patch(c, b, cx + ux * (l + 0.6), cz + uz * (l + 0.6), 1.0, 1.4, p.hash + 7010 + k, 0.004 * k);
    k++;
  }
  if (p.tarp !== null) {
    const q = c.w(p.tarp.s, p.tarp.f, 0);
    patch(c, b, q[0], q[2], 1.0, 1.4, p.hash + 7020, 0.004 * k);
  }
  return b.vertices > 0 ? b.take() : null;
}

// ---------------------------------------------------------------------------------------------------------------- things

/** A folding chair's boxes in its own frame: (forward from, to; across from, to; up from, to; frame or fabric). */
const CHAIR: readonly (readonly [number, number, number, number, number, number, 0 | 1])[] = [
  [0.13, 0.16, -0.18, -0.15, 0, 0.42, 0],
  [0.13, 0.16, 0.15, 0.18, 0, 0.42, 0],
  [-0.2, -0.17, -0.18, -0.15, 0, 0.85, 0],
  [-0.2, -0.17, 0.15, 0.18, 0, 0.85, 0],
  [-0.2, 0.2, -0.2, 0.2, 0.42, 0.45, 1],
  [-0.23, -0.2, -0.17, 0.17, 0.55, 0.82, 1],
];

function chair(c: Cx, t: CampThing, id: number): void {
  const cc = c.w(t.s, t.f, 0);
  const ux = t.ax;
  const uz = t.az;
  const vx = -uz;
  const vz = ux;
  const fab: Rgb = (
    [[0.3, 0.2, 0.16], [0.2, 0.26, 0.3], [0.32, 0.28, 0.16]] as const
  )[Math.floor(hash01(id, 3) * 3)] as Rgb;
  const frame = steelLook(STEEL, id);
  const cloth = fabricLook(fab, id, c.g(cc[0], cc[2]), 0.9);
  for (const [u0, u1, v0, v1, y0, y1, kind] of CHAIR) {
    // Standing: as written. Tipped: lying on its side, the chair's across axis the height and its up axis the way it fell (toward -across).
    const tu0 = u0;
    const tu1 = u1;
    const tv0 = t.tipped ? -y1 : v0;
    const tv1 = t.tipped ? -y0 : v1;
    const ty0 = t.tipped ? v0 + 0.2 : y0;
    const ty1 = t.tipped ? v1 + 0.2 : y1;
    const um = (tu0 + tu1) / 2;
    const vm = (tv0 + tv1) / 2;
    c.box(cc[0] + ux * um + vx * vm, cc[2] + uz * um + vz * vm, ux, uz, (tu1 - tu0) / 2, (tv1 - tv0) / 2, ty0, ty1, ty0 < 0.05, kind === 0 ? frame : cloth);
  }
}

/**
 * The heights of the ends' axes of a round body of radius `r` lying from `a` to `b` across the ground: the line is lifted until, at five stations along it and a radius to either side (across `side`), its underside
 * clears the highest ground there by 2 cm less, so no ring vertex goes under the ground: the log bridges a hollow rather than sinking into a rise.
 */
function lieOn(c: Cx, a: Vec3, b: Vec3, r: number, side: readonly [number, number]): [number, number] {
  const gAt = (t: number): number => {
    const x = a[0] + (b[0] - a[0]) * t;
    const z = a[2] + (b[2] - a[2]) * t;
    return Math.max(c.g(x, z), c.g(x + side[0] * r * 0.8, z + side[1] * r * 0.8), c.g(x - side[0] * r * 0.8, z - side[1] * r * 0.8));
  };
  const g0 = c.g(a[0], a[2]);
  const g1 = c.g(b[0], b[2]);
  let lift = 0;
  for (let k = 0; k <= 4; k++) {
    const t = k / 4;
    lift = Math.max(lift, gAt(t) - (g0 + (g1 - g0) * t));
  }
  return [g0 + lift + r - 0.02, g1 + lift + r - 0.02];
}

function logSeat(c: Cx, t: CampThing): void {
  const cc = c.w(t.s, t.f, 0);
  // Its long axis is across the facing.
  const vx = -t.az;
  const vz = t.ax;
  const r = LOG_THICK / 2;
  const h = LOG_LENGTH / 2;
  const a: Vec3 = [cc[0] - vx * h, 0, cc[2] - vz * h];
  const b: Vec3 = [cc[0] + vx * h, 0, cc[2] + vz * h];
  const [ya, yb] = lieOn(c, a, b, r, [t.ax, t.az]);
  c.m.prism([a[0], ya, a[2]], [b[0], yb, b[2]], r, 8, BARK, PALE);
}

function cooler(c: Cx, t: CampThing): void {
  const cc = c.w(t.s, t.f, 0);
  const ux = t.ax;
  const uz = t.az;
  const hu = 0.19;
  const hv = 0.3;
  const body: Look = { layer: "stucco", tint: clothTint(COOLER), colour: COOLER, wear: 0.35, kind: "grime" };
  const lid: Look = { layer: "stucco", tint: clothTint(LID), colour: LID, wear: 0.25, kind: "grime" };
  c.box(cc[0], cc[2], ux, uz, hu, hv, 0, 0.4, true, body, t.tipped ? [0.05, 0.05, 0.05] : body);
  const g0 = c.g(cc[0], cc[2]);
  if (!t.tipped) {
    c.box(cc[0], cc[2], ux, uz, hu + 0.015, hv + 0.015, 0.4, 0.45, false, lid);
    return;
  }
  // The lid hinged back past upright (100 degrees), on the rear edge: a sheet, blue outside and grey within.
  const hx = cc[0] - ux * hu;
  const hz = cc[2] - uz * hu;
  const y = g0 + 0.4;
  const lx = -0.17 * 0.38;
  const ly = 0.98 * 0.38;
  const vx = -uz;
  const vz = ux;
  c.face([[hx + vx * -hv, y, hz + vz * -hv], [hx + vx * hv, y, hz + vz * hv], [hx + vx * hv + ux * lx, y + ly, hz + vz * hv + uz * lx], [hx + vx * -hv + ux * lx, y + ly, hz + vz * -hv + uz * lx]], [-ux, 0.2, -uz], lid, { back: { colour: [0.5, 0.5, 0.48] } });
}

function backpack(c: Cx, t: CampThing): void {
  const cc = c.w(t.s, t.f, 0);
  const ux = t.ax;
  const uz = t.az;
  const vx = -uz;
  const vz = ux;
  const g0 = c.g(cc[0], cc[2]);
  const hu = 0.1;
  const hv = 0.15;
  // Leaning toward its facing by the triple (7, 24, 25): over a height of 0.5 the top moves 0.5 * 7 / 24.
  const lean = (0.5 * 7) / 24;
  const pack = fabricLook([0.16, 0.2, 0.14], 77, g0, 0.5);
  const foot = (su: number, sv: number): Vec3 => {
    const x = cc[0] + ux * hu * su + vx * hv * sv;
    const z = cc[2] + uz * hu * su + vz * hv * sv;
    return [x, c.g(x, z) - SINK, z];
  };
  const head = (su: number, sv: number): Vec3 => [cc[0] + ux * (hu * 0.85 * su + lean) + vx * hv * 0.85 * sv, g0 + 0.5, cc[2] + uz * (hu * 0.85 * su + lean) + vz * hv * 0.85 * sv];
  const cs: readonly (readonly [number, number])[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const hints: Vec3[] = [[uz, 0, -ux], [ux, 0, uz], [-uz, 0, ux], [-ux, 0, -uz]];
  for (let k = 0; k < 4; k++) {
    const a = cs[k] as readonly [number, number];
    const b = cs[(k + 1) % 4] as readonly [number, number];
    c.face([foot(a[0], a[1]), foot(b[0], b[1]), head(b[0], b[1]), head(a[0], a[1])], hints[k] as Vec3, pack);
  }
  c.face(cs.map(([a, b]) => head(a, b)), [0, 1, 0], pack);
  // Two straps hanging on the face away from its lean, 3 cm off the cloth.
  for (const sv of [-0.08, 0.08]) {
    c.box(cc[0] - ux * (hu + 0.03 - lean * 0.3) + vx * sv, cc[2] - uz * (hu + 0.03 - lean * 0.3) + vz * sv, ux, uz, 0.012, 0.02, 0.1, 0.42, false, [0.1, 0.1, 0.09]);
  }
}

function lantern(c: Cx, t: CampThing): void {
  const cc = c.w(t.s, t.f, 0);
  const g0 = c.g(cc[0], cc[2]);
  const ux = t.ax;
  const uz = t.az;
  const metal: Rgb = [0.1, 0.1, 0.1];
  const glass: Rgb = [0.35, 0.36, 0.37];
  if (!t.tipped) {
    // A 1.3 m pole, sunk 10 cm, a hook out at the top and a small unlit lantern hung from it.
    c.m.prism([cc[0], g0 - 0.1, cc[2]], [cc[0], g0 + 1.3, cc[2]], 0.02, 6, [0.24, 0.19, 0.13], [0.4, 0.33, 0.24]);
    const hx = cc[0] + ux * 0.14;
    const hz = cc[2] + uz * 0.14;
    c.m.prism([cc[0], g0 + 1.28, cc[2]], [hx, g0 + 1.28, hz], 0.01, 4, metal, null);
    c.m.prism([hx, g0 + 1.27, hz], [hx, g0 + 1.2, hz], 0.006, 4, metal, null);
    c.box(hx, hz, ux, uz, 0.06, 0.06, 0.98, 1.0, false, metal);
    c.box(hx, hz, ux, uz, 0.05, 0.05, 1.0, 1.16, false, glass);
    c.box(hx, hz, ux, uz, 0.06, 0.06, 1.16, 1.2, false, metal);
    return;
  }
  // Fallen: the pole lying on the ground along its facing, the lantern at its far end on its side.
  const a: Vec3 = [cc[0] - ux * 0.65, 0, cc[2] - uz * 0.65];
  const b: Vec3 = [cc[0] + ux * 0.65, 0, cc[2] + uz * 0.65];
  c.m.prism([a[0], c.g(a[0], a[2]) + 0.025, a[2]], [b[0], c.g(b[0], b[2]) + 0.025, b[2]], 0.02, 6, [0.24, 0.19, 0.13], [0.4, 0.33, 0.24]);
  const lx = b[0] + ux * 0.16;
  const lz = b[2] + uz * 0.16;
  c.box(lx, lz, ux, uz, 0.12, 0.06, 0, 0.12, true, glass, metal);
}

function stump(c: Cx, t: CampThing, id: number): void {
  const cc = c.w(t.s, t.f, 0);
  const g0 = c.g(cc[0], cc[2]);
  c.lump(cc[0], cc[2], 8, 0.22, 0.2, hash01(id, 5) * 6.28, g0 + 0.38, SINK, 0.08, id, { layer: "planks_weathered", tint: [1.8, 1.5, 1.2], colour: BARK, wear: 0.4, kind: "moss", turned: true, shift: 0.3 }, PALE);
}

function bedroll(c: Cx, t: CampThing): void {
  const cc = c.w(t.s, t.f, 0);
  const vx = -t.az;
  const vz = t.ax;
  const h = 0.45;
  const r = 0.11;
  const a: Vec3 = [cc[0] - vx * h, 0, cc[2] - vz * h];
  const b: Vec3 = [cc[0] + vx * h, 0, cc[2] + vz * h];
  const [ya, yb] = lieOn(c, a, b, r, [t.ax, t.az]);
  c.m.prism([a[0], ya, a[2]], [b[0], yb, b[2]], r, 8, [0.28, 0.26, 0.18], [0.16, 0.15, 0.1]);
}

function things(c: Cx): void {
  const p = c.p;
  p.things.forEach((t, k) => {
    const id = p.hash + 31 * k;
    if (t.kind === 0) chair(c, t, id);
    else if (t.kind === 1) logSeat(c, t);
    else if (t.kind === 2) cooler(c, t);
    else if (t.kind === 3) backpack(c, t);
    else if (t.kind === 4) lantern(c, t);
    else if (t.kind === 5) stump(c, t, id);
    else bedroll(c, t);
  });
}

// ---------------------------------------------------------------------------------------------------------------- tarp and line

function tarp(c: Cx): void {
  const q = c.p.tarp;
  if (q === null) return;
  const { m } = c;
  const cc = c.w(q.s, q.f, 0);
  const ux = q.ax;
  const uz = q.az;
  const vx = -uz;
  const vz = ux;
  const l = TARP_DEEP / 2;
  const w = TARP_WIDE / 2;
  const pt = (a: number, b: number): [number, number] => [cc[0] + ux * a + vx * b, cc[2] + uz * a + vz * b];
  const look = fabricLook(TARP, 9, c.g(cc[0], cc[2]), 1.7);
  // The high edge (+axis) on two poles at its ends; the low edge pegged to the ground; one sag of 0.15 at mid-span.
  const hi = [pt(l, -w), pt(l, w)] as const;
  const topY = hi.map((h) => c.g(h[0], h[1]) + TARP_POLE);
  const highAt = (b: number): number => (topY[0] as number) + ((topY[1] as number) - (topY[0] as number)) * ((b + w) / (2 * w));
  const row = (a: number, b: number): Vec3 => {
    const x = pt(a, b);
    const gy = c.g(x[0], x[1]);
    if (a === l) return [x[0], highAt(b), x[1]];
    if (a === -l) return [x[0], gy + 0.02, x[1]];
    const low = gy + 0.02;
    return [x[0], Math.max(low + 0.12, (low + highAt(b)) / 2 - 0.15), x[1]];
  };
  const as = [-l, 0, l];
  const bs = [-w, 0, w];
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 2; j++) {
      c.face([row(as[i] as number, bs[j] as number), row(as[i + 1] as number, bs[j] as number), row(as[i + 1] as number, bs[j + 1] as number), row(as[i] as number, bs[j + 1] as number)], [0, 1, 0], look, { back: true });
    }
  }
  for (let j = 0; j < 2; j++) {
    const h = hi[j] as readonly [number, number];
    const x = h[0];
    const z = h[1];
    m.prism([x, c.g(x, z) - 0.1, z], [x, topY[j] as number, z], 0.025, 6, [0.24, 0.19, 0.13], null);
    // Guy lines: from the pole's top to a peg out beyond the high edge.
    const sv = j === 0 ? -1 : 1;
    const peg = pt(l + 0.7, sv * (w + 0.3));
    m.prism([x, (topY[j] as number) - 0.05, z], [peg[0], c.g(peg[0], peg[1]) + 0.02, peg[1]], 0.01, 3, ROPE, null);
    // From the low corner to a peg just past it.
    const lo = row(-l, sv * w);
    const lp = pt(-l - 0.5, sv * (w + 0.3));
    m.prism(lo, [lp[0], c.g(lp[0], lp[1]) + 0.02, lp[1]], 0.01, 3, ROPE, null);
  }
}

function line(c: Cx): void {
  const q = c.p.line;
  if (q === null) return;
  const { m } = c;
  const a = c.w(q.s0, q.f0, 0);
  const b = c.w(q.s1, q.f1, 0);
  const ya = q.g0 + LINE_POLE;
  const yb = q.g1 + LINE_POLE;
  for (const [pt, y, g] of [[a, ya, q.g0], [b, yb, q.g1]] as const) m.prism([pt[0], g - 0.1, pt[2]], [pt[0], y, pt[2]], 0.022, 6, [0.24, 0.19, 0.13], null);
  const n = 6;
  const at = (k: number): Vec3 => {
    const t = k / n;
    return [a[0] + (b[0] - a[0]) * t, ya + (yb - ya) * t - 0.12 * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  };
  for (let k = 0; k < n; k++) m.prism(at(k), at(k + 1), 0.006, 3, ROPE, null);
  // One plain towel hung over the rope at its middle, 0.6 wide and 0.8 long, hanging down on both sides (a sheet seen from both).
  const mid = at(3);
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const dl = Math.hypot(dx, dz);
  const tx = dx / dl;
  const tz = dz / dl;
  c.face([[mid[0] - tx * 0.3, mid[1] - 0.01, mid[2] - tz * 0.3], [mid[0] + tx * 0.3, mid[1] - 0.01, mid[2] + tz * 0.3], [mid[0] + tx * 0.3, mid[1] - 0.42, mid[2] + tz * 0.3], [mid[0] - tx * 0.3, mid[1] - 0.42, mid[2] - tz * 0.3]], [-tz, 0, tx], { layer: "stucco", tint: clothTint(TOWEL), colour: TOWEL, wear: 0.3, kind: "grime" }, { back: { colour: [0.5, 0.47, 0.38] } });
}

// ---------------------------------------------------------------------------------------------------------------- the far form

function far(c: Cx): void {
  const p = c.p;
  for (const t of p.tents) {
    const l = t.length / 2;
    const w = t.width / 2;
    const cc = c.w(t.s, t.f, 0);
    const ux = t.ax;
    const uz = t.az;
    const vx = -uz;
    const vz = ux;
    const pt = (a: number, b: number): [number, number] => [cc[0] + ux * a + vx * b, cc[2] + uz * a + vz * b];
    const rgb = FABRIC[t.colour] as Rgb;
    const gg = t.ground;
    const cs = [pt(-l, -w), pt(l, -w), pt(l, w), pt(-l, w)] as const;
    if (t.state === 2) {
      c.face(cs.map((q, k): Vec3 => [q[0], (gg[k] as number) + 0.12, q[1]]), [0, 1, 0], rgb, { back: true });
      continue;
    }
    const door = (gg[1] + gg[2]) / 2 + t.height;
    const rear = (gg[0] + gg[3]) / 2 + (t.state === 3 ? 0.35 : t.height);
    const R1 = pt(l, 0);
    const R0 = pt(-l, 0);
    const b = (k: number): Vec3 => [(cs[k] as [number, number])[0], (gg[k] as number) - SINK, (cs[k] as [number, number])[1]];
    const r1: Vec3 = [R1[0], door, R1[1]];
    const r0: Vec3 = [R0[0], rear, R0[1]];
    c.face([b(0), b(1), r1, r0], [-vx * t.height, w, -vz * t.height], rgb);
    c.face([b(2), b(3), r0, r1], [vx * t.height, w, vz * t.height], rgb);
    c.face([b(1), b(2), r1], [ux, 0, uz], t.state === 1 ? DARK : rgb);
    c.face([b(3), b(0), r0], [-ux, 0, -uz], rgb);
  }
  const q = p.tarp;
  if (q !== null) {
    const cc = c.w(q.s, q.f, 0);
    const vx = -q.az;
    const vz = q.ax;
    const l = TARP_DEEP / 2;
    const w = TARP_WIDE / 2;
    const pt = (a: number, b: number): [number, number] => [cc[0] + q.ax * a + vx * b, cc[2] + q.az * a + vz * b];
    const cs = [pt(-l, -w), pt(l, -w), pt(l, w), pt(-l, w)] as const;
    c.face(cs.map((x, k): Vec3 => [x[0], (q.ground[k] as number) + (k === 1 || k === 2 ? TARP_POLE : 0.02), x[1]]), [0, 1, 0], TARP, { back: true });
    // Its two poles, as sheets along the high edge (the guy lines come down from their tops).
    for (const k of [1, 2]) sheet(c, (cs[k] as [number, number])[0], (cs[k] as [number, number])[1], vx, vz, 0.1, TARP_POLE, BARK);
  }
  // The fire ring as a low dark box (a stone's ring and the ash).
  const fc = c.w(p.fire.s, p.fire.f, 0);
  c.box(fc[0], fc[2], p.fx, p.fz, FIRE_RADIUS + 0.12, FIRE_RADIUS + 0.12, 0.0, 0.2, true, [0.12, 0.11, 0.1]);
  // Logs, a cooler, a pack and a stump as boxes; a chair, a pole and a lantern as one upright sheet each (the near form's things stand within a metre of them).
  for (const t of p.things) {
    const cc = c.w(t.s, t.f, 0);
    const ux = t.ax;
    const uz = t.az;
    if (t.kind === 1) c.box(cc[0], cc[2], -uz, ux, LOG_LENGTH / 2, LOG_THICK / 2, 0, LOG_THICK - 0.04, true, BARK);
    else if (t.kind === 5) c.box(cc[0], cc[2], ux, uz, 0.2, 0.2, 0, 0.38, true, BARK);
    else if (t.kind === 2) c.box(cc[0], cc[2], ux, uz, 0.19, 0.3, 0, 0.4, true, COOLER);
    else if (t.kind === 3) c.box(cc[0], cc[2], ux, uz, 0.1, 0.15, 0, 0.5, true, [0.16, 0.2, 0.14]);
    else if (t.kind === 0) sheet(c, cc[0], cc[2], -uz, ux, 0.2, t.tipped ? 0.4 : 0.85, STEEL);
    else if (t.kind === 4) sheet(c, cc[0], cc[2], t.tipped ? ux : -uz, t.tipped ? uz : ux, t.tipped ? 0.7 : 0.1, t.tipped ? 0.1 : 1.3, BARK);
  }
  // The line's poles and the rope between them, as sheets.
  const q2 = p.line;
  if (q2 !== null) {
    const a = c.w(q2.s0, q2.f0, 0);
    const b = c.w(q2.s1, q2.f1, 0);
    const dl = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const tx = (b[0] - a[0]) / dl;
    const tz = (b[2] - a[2]) / dl;
    sheet(c, a[0], a[2], -tz, tx, 0.1, LINE_POLE + 0.1, BARK);
    sheet(c, b[0], b[2], -tz, tx, 0.1, LINE_POLE + 0.1, BARK);
    const ya = q2.g0 + LINE_POLE;
    const yb = q2.g1 + LINE_POLE;
    c.face([[a[0], ya + 0.03, a[2]], [b[0], yb + 0.03, b[2]], [b[0], yb - 0.55, b[2]], [a[0], ya - 0.55, a[2]]], [-tz, 0, tx], ROPE, { back: true });
  }
}

/** An upright sheet centred at `(x, z)`, its width along `(tx, tz)` (half `hw`), from the ground (less 3 cm) to `h` over it; both faces. */
function sheet(c: Cx, x: number, z: number, tx: number, tz: number, hw: number, h: number, colour: Rgb): void {
  const g = c.g(x, z);
  const a: [number, number] = [x - tx * hw, z - tz * hw];
  const b: [number, number] = [x + tx * hw, z + tz * hw];
  c.face([[a[0], g - SINK, a[1]], [b[0], g - SINK, b[1]], [b[0], g + h, b[1]], [a[0], g + h, a[1]]], [-tz, 0, tx], colour, { back: true });
}

// ---------------------------------------------------------------------------------------------------------------- entry points

/** One camp's arrays at a level of detail, in slices (the scheduler's discipline: a slice of the work, then a yield). */
export function* campSlices(plan: CampPlan, lod: CampLod): Slices<{ solid: MeshArrays | null; flat: MeshArrays | null }> {
  const m = new MeshBuilder();
  const c = new Cx(m, plan);
  if (lod === 1) {
    far(c);
    return { solid: m.vertices > 0 ? m.take() : null, flat: null };
  }
  fire(c);
  if (sliceDue()) yield;
  plan.tents.forEach((t, k) => {
    const id = plan.hash + 977 * (k + 1);
    if (t.state === 2) fallenTent(c, t, id);
    else ridgeTent(c, t, id);
    // The bag lies half out of the door end: its middle 15 cm in from the door's plane (under a fallen tent's edge, out from it).
    if (t.bagOut) sleepingBag(c, t, t.length / 2 - 0.15, id);
  });
  if (sliceDue()) yield;
  tarp(c);
  line(c);
  things(c);
  return { solid: m.vertices > 0 ? m.take() : null, flat: ground(c) };
}

/** One camp's arrays, built at once. */
export function campArrays(plan: CampPlan, lod: CampLod): { solid: MeshArrays | null; flat: MeshArrays | null } {
  const it = campSlices(plan, lod);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}
