/**
 * The festoons: strings of bulbs hung between the quay's lamp posts along the downtown's quay and between the lamp posts of the public pier,
 * as a harbour town strings its waterfront for the evening. Derived here, in the drawing, from the plan's own lamps (`plan.harbour.lights`: a quay
 * lamp or a pier lamp is a post), so the plan is as it was.
 *
 * A span is a thin dark wire between two posts of one run, hung under the lamps' heads with a sag, and the bulbs hang along it a stride apart, each a round warm
 * bulb (about 2700 K) with a halo: four corners at one point in the glass layer, which the vertex stage unfolds into a square that faces the eye (`townMaterial.ts`, `BILLBOARD_VERTEX`) and the
 * pixel makes a small bright core and a soft halo of (`bulbCode`), by its own night code (`hours.ts`: on from dusk by a step of its own, off between 23:00 and 02:30 or at dawn for one in
 * ten). Nothing of it is lit by day; nothing lights from it (the bulbs are glows, as a window is).
 *
 * `festoonsFor` is the pure list (the spans and the bulbs), which `festoonGeometry` draws and a test reads. Authored, not researched: the stride, the sag, the heights.
 */
import { BULB_SEED, UNTIL_DAWN, nightCode } from "./hours.js";
import { withMat } from "./materials.js";
import type { MeshBuilder, Rgb, Vec3 } from "./meshBuilder.js";
import { isWorkKind, workLensAt, type WorkKind } from "./props/lamps.js";
import { rnd, tube } from "./props/kit.js";
import type { Detail, Sink, TownGround } from "./townTypes.js";
import type { Light } from "../../sim/town/types.js";

/** Two posts of a run are strung together when they stand this far apart or less, metres. */
export const FESTOON_SPAN_MAX = 46;
/** Where the wire is made fast on a post, metres under the post's top (a quay lamp's is 7 m, a pier lamp's 4.5), and how far the wire sags at its middle, as a share of the span. */
const HUNG_UNDER: Readonly<Record<"quay" | "pier", number>> = { quay: 2.6, pier: 1.0 };
const SAG_SHARE: Readonly<Record<"quay" | "pier", number>> = { quay: 0.04, pier: 0.035 };
/** The distance between bulbs along the wire, metres, on the full tier (the low tier hangs every other one). */
export const BULB_STRIDE = 1.7;
/** How far a bulb hangs under the wire, metres, and the wire's radius and colour: thin and dark. */
const BULB_HANG = 0.14;
const WIRE_RADIUS = 0.007;
/** Half the side of a bulb's square as it is laid (the vertex stage unfolds it to the bulb's own size), metres. */
const BULB_SQUARE = 0.01;
const WIRE_COLOUR: Rgb = [0.02, 0.02, 0.024];

export type FestoonSpan = {
  readonly kind: "quay" | "pier";
  readonly a: Vec3;
  readonly b: Vec3;
  /** How far the wire hangs at its middle, metres. */
  readonly sag: number;
  readonly length: number;
};

export type FestoonBulb = { readonly x: number; readonly y: number; readonly z: number; readonly code: number; readonly span: number; readonly k: number };

export type Festoons = { readonly spans: readonly FestoonSpan[]; readonly bulbs: readonly FestoonBulb[] };

type Post = { readonly x: number; readonly z: number; readonly base: number; readonly height: number; readonly seed: number };

const cache = new WeakMap<TownGround, Festoons>();

/** The posts of one kind of the plan's lamps, in the world. */
function posts(g: TownGround, kind: WorkKind, keep: (l: Light) => boolean): Post[] {
  const out: Post[] = [];
  for (const l of g.plan.harbour.lights) {
    if (l.kind !== kind || !isWorkKind(l.kind) || !keep(l)) continue;
    const at = workLensAt(g, l as Light & { kind: WorkKind });
    out.push({ x: g.anchor.x + l.x, z: g.anchor.z + l.z, base: at.base, height: l.height, seed: l.seed ?? 0 });
  }
  return out;
}

/** How far a point is from the segment ab (plan frame). */
function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / Math.max(1e-9, dx * dx + dz * dz)));
  return Math.sqrt((px - ax - dx * t) * (px - ax - dx * t) + (pz - az - dz * t) * (pz - az - dz * t));
}

/** The wire between two posts, the bulbs along it, and each bulb's code. */
function strung(kind: "quay" | "pier", a: Post, b: Post, index: number, spans: FestoonSpan[], bulbs: FestoonBulb[]): void {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const length = Math.sqrt(dx * dx + dz * dz);
  if (length < 4 || length > FESTOON_SPAN_MAX) return;
  const ya = a.base + a.height - HUNG_UNDER[kind];
  const yb = b.base + b.height - HUNG_UNDER[kind];
  const sag = length * SAG_SHARE[kind];
  spans.push({ kind, a: [a.x, ya, a.z], b: [b.x, yb, b.z], sag, length });
  const n = Math.max(2, Math.round(length / BULB_STRIDE));
  for (let k = 1; k < n; k++) {
    const t = k / n;
    const seed = (a.seed * 31 + k * 7 + index) | 0;
    // Each bulb comes on by a step of its own from just before dusk to after, and goes out between 23:00 and 02:30; one in ten burn until dawn.
    const on = 6 + Math.floor(rnd(seed, 81) * 10);
    const off = rnd(seed, 82) < 0.1 ? UNTIL_DAWN : 12 + Math.floor(rnd(seed, 83) * 15);
    bulbs.push({ x: a.x + dx * t, y: ya + (yb - ya) * t - 4 * sag * t * (1 - t) - BULB_HANG, z: a.z + dz * t, code: nightCode(on, off), span: index, k });
  }
}

/** Every span and bulb the town strings: the downtown's quay lamps in a run along the quay, and the public pier's lamps in a zigzag down it. */
export function festoonsFor(g: TownGround): Festoons {
  const hit = cache.get(g);
  if (hit !== undefined) return hit;
  const spans: FestoonSpan[] = [];
  const bulbs: FestoonBulb[] = [];
  const quay = g.plan.quays[0];
  if (quay !== undefined) {
    // The posts along the downtown's quay (not the far bank's, where the terminal's quay stands): within 8 m of its line, in a run from one end to the other.
    const qa = { x: g.anchor.x + quay.a.x, z: g.anchor.z + quay.a.z };
    const qb = { x: g.anchor.x + quay.b.x, z: g.anchor.z + quay.b.z };
    const run = posts(g, "quay lamp", (l) => distToSegment(g.anchor.x + l.x, g.anchor.z + l.z, qa.x, qa.z, qb.x, qb.z) < 8).sort((p, q) => p.x - q.x);
    for (let i = 1; i < run.length; i++) strung("quay", run[i - 1] as Post, run[i] as Post, spans.length, spans, bulbs);
  }
  // The public pier: its posts within 6 m of its centre line, in a run along each edge.
  for (const street of g.plan.streets) {
    if (street.kind !== "wharf") continue;
    const ax = g.anchor.x + street.a.x;
    const bx = g.anchor.x + street.b.x;
    const near = posts(g, "pier lamp", (l) => distToSegment(g.anchor.x + l.x, g.anchor.z + l.z, ax, g.anchor.z + street.a.z, bx, g.anchor.z + street.b.z) < 6);
    // The posts are on the pier's two edges, alternating: the string zigzags down it, post to post along its length.
    const along = Math.abs(street.b.z - street.a.z) >= Math.abs(street.b.x - street.a.x) ? "z" : "x";
    const run = near.sort((p, q) => (along === "z" ? p.z - q.z : p.x - q.x));
    for (let i = 1; i < run.length; i++) strung("pier", run[i - 1] as Post, run[i] as Post, spans.length, spans, bulbs);
  }
  const out = { spans, bulbs };
  cache.set(g, out);
  return out;
}

/** The wires into the standing layer's cells and the bulbs into the glass layer's (each four corners at one point: the vertex stage unfolds them toward the eye). */
export function festoonGeometry(g: TownGround, sink: Sink, detail: Detail = "full", glass?: Sink): void {
  const { spans, bulbs } = festoonsFor(g);
  const at = (x: number, z: number): MeshBuilder => sink(x, z);
  for (const s of spans) {
    const segs = detail === "low" ? 4 : Math.max(5, Math.round(s.length / 4));
    const pts: Vec3[] = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      pts.push([s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t - 4 * s.sag * t * (1 - t), s.a[2] + (s.b[2] - s.a[2]) * t]);
    }
    withMat("steel", () => tube(at(s.a[0], s.a[2]), pts, WIRE_RADIUS, WIRE_COLOUR, 3, true));
  }
  if (glass === undefined) return;
  for (const b of bulbs) {
    if (detail === "low" && b.k % 2 === 1) continue;
    const m = glass(b.x, b.z);
    // Two small squares (a centimetre each way), back to back: the vertex stage unfolds each into a square that faces the eye, and whichever the eye is on the front of is drawn.
    const c = (dx: number, dz: number): Vec3 => [b.x + dx, b.y, b.z + dz];
    const look = { clear: 0.5, seed: BULB_SEED, tilt: [b.code, 0] } as const;
    const corners = [c(-BULB_SQUARE, -BULB_SQUARE), c(BULB_SQUARE, -BULB_SQUARE), c(BULB_SQUARE, BULB_SQUARE), c(-BULB_SQUARE, BULB_SQUARE)];
    const uv: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
    m.sheet(corners, uv, [0, 1, 2, 0, 2, 3], [0, 1, 0], [0, 0, 0], look);
    m.sheet(corners, uv, [0, 1, 2, 0, 2, 3], [0, -1, 0], [0, 0, 0], look);
  }
}
