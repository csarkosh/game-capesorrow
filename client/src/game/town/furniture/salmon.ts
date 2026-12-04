/**
 * The salmon house's own things (`sim/inside/designs/restaurant.ts`): the host's stand at the door, the glass fishing floats hung in rope netting, and a king salmon
 * mounted on a cedar plaque. Every polygon a fan of a convex outline (`Geo.poly`).
 */
import type { Decor, Item } from "../../../sim/inside/design.js";
import type { Rgb } from "../meshBuilder.js";
import type { Geo } from "./kit.js";

const CEDAR: Rgb = [1.15, 0.78, 0.6];

/** The host's stand: a dark-wood lectern 0.7 m wide and 0.5 deep, its top sloped toward the host behind it, a lamp on a brass stem and an open book of reservations. */
export function hostStand(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  // The front (toward the door, `f` +) is panelled; the host stands at `f` -.
  L.box(-0.22, 0.22, -0.34, 0.34, 0, 0.08, "dark_wood", { tint: [0.7, 0.7, 0.7] });
  L.box(-0.2, 0.2, -0.32, 0.32, 0.08, 1.02, "dark_wood");
  L.box(0.2, 0.215, -0.26, 0.26, 0.2, 0.92, "oak", { tint: CEDAR });
  // The sloped top: higher at the front, overhanging a little.
  L.poly([[-0.25, -0.35, 1.04], [0.24, -0.35, 1.12], [0.24, 0.35, 1.12], [-0.25, 0.35, 1.04]], [-0.16, 0, 1], "dark_wood", { tint: [1.2, 1.2, 1.2] });
  // The book, open: two pale pages on the top.
  L.poly([[-0.17, -0.2, 1.055], [0.08, -0.2, 1.097], [0.08, 0, 1.1], [-0.17, 0, 1.058]], [-0.16, 0, 1], "paper", { tint: [1.15, 1.12, 1.0] });
  L.poly([[-0.17, 0, 1.058], [0.08, 0, 1.1], [0.08, 0.2, 1.097], [-0.17, 0.2, 1.055]], [-0.16, 0, 1], "paper", { tint: [1.1, 1.07, 0.96] });
  // The lamp: a brass stem at the top's right and a green shade lit warm under it.
  L.frustum(0.12, 0.28, 1.11, 1.38, 0.012, 0.012, 5, "brass", undefined, false, false);
  L.frustum(0.05, 0.28, 1.32, 1.4, 0.09, 0.05, 8, "glass", { tint: [0.25, 0.7, 0.4], glow: 0.9 }, true, true);
}

/** A float's colour by its place in the net: green, amber, deep green, pale aqua. */
const FLOAT_TINTS: readonly Rgb[] = [[0.35, 0.95, 0.55], [1.5, 0.95, 0.35], [0.2, 0.6, 0.4], [0.55, 1.1, 1.0]];

/**
 * Glass fishing floats in a sag of rope netting under the ceiling: `p0` long along the item's right, three to five floats (by the length), the rope a
 * line from end to end sagging 0.25 m in the middle, each float hung under it in a net of a few strands; `p1` metres lower than the ceiling on cords (a tall room's).
 */
export function floatNet(g: Geo, it: Item): void {
  const len = it.p[0] ?? 2;
  const L = g.at(it.s, it.d, it.face);
  const top = g.ceiling - 0.05 - (it.p[1] ?? 0);
  const sag = (r: number): number => top - 0.25 * (1 - (2 * r / len) * (2 * r / len));
  const rope = { tint: [0.75, 0.6, 0.4] as Rgb };
  // The rope, in eight lengths, and the two hooks at its ends.
  const n = 8;
  for (let i = 0; i < n; i++) {
    const r0 = -len / 2 + (i * len) / n;
    const r1 = -len / 2 + ((i + 1) * len) / n;
    g.tube(L.p(0, r0, sag(r0)), L.p(0, r1, sag(r1)), 0.008, 4, "cloth", rope);
  }
  for (const r of [-len / 2, len / 2]) g.tube(L.p(0, r, top), L.p(0, r, g.ceiling - 0.001), 0.006, 4, "steel", { tint: [0.3, 0.3, 0.3] });
  const count = Math.max(3, Math.min(5, Math.round(len / 0.55)));
  for (let k = 0; k < count; k++) {
    const r = -len / 2 + ((k + 0.5) * len) / count;
    const rad = 0.075 + 0.025 * ((k * 7 + it.id) % 3) / 2;
    const y = sag(r) - 0.06 - rad - 0.04 * (k % 2);
    const tint = FLOAT_TINTS[(k + it.id) % FLOAT_TINTS.length] as Rgb;
    // The ball, in four stacks of eight sides, a little lit so it reads as glass.
    const prof: readonly (readonly [number, number])[] = [[-1, 0], [-0.7, 0.71], [0, 1], [0.7, 0.71], [1, 0]];
    for (let j = 0; j + 1 < prof.length; j++) {
      const a = prof[j] as readonly [number, number];
      const b = prof[j + 1] as readonly [number, number];
      L.frustum(0, r, y + a[0] * rad, y + b[0] * rad, a[1] * rad + 0.001, b[1] * rad + 0.001, 8, "glass", { tint, glow: 0.35 }, false, false);
    }
    // Its net: four strands from the rope down round the ball, crossed by a band at its middle.
    for (let q = 0; q < 4; q++) {
      const a = (q / 4) * Math.PI * 2 + 0.4;
      const df = Math.cos(a) * (rad + 0.006);
      const dr = Math.sin(a) * (rad + 0.006);
      g.tube(L.p(0, r, sag(r)), L.p(df, r + dr, y), 0.003, 3, "cloth", rope);
      g.tube(L.p(df, r + dr, y), L.p(df * 0.5, r + dr * 0.5, y - rad * 0.9), 0.003, 3, "cloth", rope);
    }
  }
}

/**
 * A king salmon mounted on a cedar plaque, `w` by `h`, its middle at `y`: the fish 85 percent of the plaque's length, head to the left as the room sees it,
 * its back a dark blue-green over a silver flank, a spotted tail forked, a dark eye and a small brass plate under it.
 */
export function mountedFish(g: Geo, dc: Decor): void {
  const L = g.at(dc.s, dc.d, dc.face);
  const w = dc.w / 2;
  const h = dc.h / 2;
  const y = dc.y;
  // The plaque: a board with its corners cut, standing 3 cm off the wall, and a brass plate under the fish.
  L.box(0, 0.03, -w, w, y - h, y + h, "oak", { tint: CEDAR }, true, true);
  L.poly([[0.031, -w + 0.06, y - h + 0.03], [0.031, w - 0.06, y - h + 0.03], [0.031, w, y - h + 0.09], [0.031, w, y + h - 0.09], [0.031, w - 0.06, y + h - 0.03], [0.031, -w + 0.06, y + h - 0.03], [0.031, -w, y + h - 0.09], [0.031, -w, y - h + 0.09]], [1, 0, 0], "oak", { tint: [1.3, 0.9, 0.7] });
  L.box(0.031, 0.036, -0.12, 0.12, y - h + 0.05, y - h + 0.1, "brass");
  // The fish's length along `r`: its snout at `-a`, the root of the tail at `b`, the fork at `b + t`. Its depth at a place along it is a lens, deepest a third back.
  const len = 0.85 * dc.w;
  const a = len * 0.5;
  const b = len * 0.3;
  const t = len * 0.2;
  const depth = Math.min(dc.h * 0.62, len * 0.24);
  const cy = y + 0.02;
  const f = 0.05;
  const half = (r: number): number => {
    // From the snout (0) to the tail's root (1): up quickly to the deepest at 0.33, down to a third of it at the root.
    const u = (r + a) / (a + b);
    return u < 0.33 ? depth * 0.5 * Math.sqrt(u / 0.33) : depth * 0.5 * (1 - 0.68 * ((u - 0.33) / 0.67));
  };
  const n = 10;
  const at = (i: number): number => -a + ((a + b) * i) / n;
  const silver = { tint: [1.35, 1.38, 1.4] as Rgb };
  const back = { tint: [0.22, 0.38, 0.42] as Rgb };
  const belly = { tint: [1.55, 1.5, 1.45] as Rgb };
  for (let i = 0; i < n; i++) {
    const r0 = at(i);
    const r1 = at(i + 1);
    const h0 = half(r0);
    const h1 = half(r1);
    // Three bands: the dark back, the silver flank, the pale belly; each a quad, so each convex.
    L.poly([[f, r0, cy + h0 * 0.25], [f, r1, cy + h1 * 0.25], [f, r1, cy + h1], [f, r0, cy + h0]], [1, 0, 0], "steel", back);
    L.poly([[f, r0, cy - h0 * 0.45], [f, r1, cy - h1 * 0.45], [f, r1, cy + h1 * 0.25], [f, r0, cy + h0 * 0.25]], [1, 0, 0], "steel", silver);
    L.poly([[f, r0, cy - h0], [f, r1, cy - h1], [f, r1, cy - h1 * 0.45], [f, r0, cy - h0 * 0.45]], [1, 0, 0], "paper", belly);
  }
  // The body's thickness: a rim from the plaque to the face along its top and bottom.
  for (let i = 0; i < n; i++) {
    const r0 = at(i);
    const r1 = at(i + 1);
    L.poly([[0.03, r0, cy + half(r0)], [0.03, r1, cy + half(r1)], [f, r1, cy + half(r1)], [f, r0, cy + half(r0)]], [0, 0, 1], "steel", back);
    L.poly([[f, r0, cy - half(r0)], [f, r1, cy - half(r1)], [0.03, r1, cy - half(r1)], [0.03, r0, cy - half(r0)]], [0, 0, -1], "paper", belly);
  }
  // The tail: two lobes from the root, each a triangle, the upper dark and spotted.
  const root = half(b) * 0.9;
  L.poly([[f, b, cy], [f, b, cy + root], [f, b + t, cy + depth * 0.62], [f, b + t * 0.72, cy + depth * 0.1]], [1, 0, 0], "steel", back);
  L.poly([[f, b, cy - root], [f, b, cy], [f, b + t * 0.72, cy - depth * 0.08], [f, b + t, cy - depth * 0.55]], [1, 0, 0], "steel", { tint: [0.45, 0.6, 0.62] });
  for (let k = 0; k < 5; k++) {
    const sr = b * 0.1 + ((b + t * 0.6 - b * 0.1) * k) / 4;
    const sy = cy + half(Math.min(sr, b)) * 0.6 + 0.01 * (k % 2);
    L.poly([[f + 0.002, sr - 0.008, sy - 0.008], [f + 0.002, sr + 0.008, sy - 0.008], [f + 0.002, sr + 0.008, sy + 0.008], [f + 0.002, sr - 0.008, sy + 0.008]], [1, 0, 0], "steel", { tint: [0.05, 0.06, 0.06] });
  }
  // The dorsal fin, the gill's line and the eye.
  const fr = -a + (a + b) * 0.4;
  L.poly([[f, fr - 0.06, cy + half(fr - 0.06)], [f, fr + 0.07, cy + half(fr + 0.07)], [f, fr, cy + half(fr) + 0.05]], [1, 0, 0], "steel", back);
  const gr = -a + (a + b) * 0.16;
  L.poly([[f + 0.002, gr, cy - half(gr) * 0.7], [f + 0.002, gr + 0.01, cy - half(gr) * 0.7], [f + 0.002, gr + 0.01, cy + half(gr) * 0.6], [f + 0.002, gr, cy + half(gr) * 0.6]], [1, 0, 0], "steel", { tint: [0.3, 0.32, 0.34] });
  const er = -a + (a + b) * 0.07;
  const ey = cy + half(er) * 0.3;
  L.poly([[f + 0.003, er - 0.012, ey - 0.012], [f + 0.003, er + 0.012, ey - 0.012], [f + 0.003, er + 0.012, ey + 0.012], [f + 0.003, er - 0.012, ey + 0.012]], [1, 0, 0], "steel", { tint: [0.02, 0.02, 0.02] });
}
