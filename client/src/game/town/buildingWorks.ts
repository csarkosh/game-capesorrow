/**
 * The working port's buildings, each told at a glance from across the water by what its trade puts on it: an ICE HOUSE's tower and the chute that carries the ice to the boats; a NET SHED's racks of net with their cork floats; a
 * BOAT SHED's great doors; the HARBOUR MASTER's office with its flagpole and signal mast; a FREIGHT DEPOT's raised loading dock under a canopy, and its roll-up doors; a MACHINE SHOP's roof monitors and chimney; a MARINE SUPPLY's
 * crab pots and buoys in front; a SUBSTATION's transformers; a transit shed's (a `port terminal shed`'s) ridge monitor and the doors along its quay side; a fish plant's chimney. Called by `buildingParts.ts` for every
 * building, adds only for its own kinds, and leaves the rest of its kind's parts to be drawn after it. Every dimension and colour is authored; the low tier leaves off the small trim.
 */
import type { Building } from "../../sim/town/types.js";
import { hash01, scaled, type Rgb, type Vec3 } from "./meshBuilder.js";
import { wat, wbox, wquad, type WallRef } from "./buildingKit.js";
import { withMat } from "./materials.js";
import type { PartsIn } from "./buildingParts.js";

const GALVANISED: Rgb = [0.6, 0.62, 0.64];
const DARK_DOOR: Rgb = [0.13, 0.13, 0.14];
const CONCRETE: Rgb = [0.5, 0.5, 0.48];
const STEEL: Rgb = [0.34, 0.36, 0.38];
const BRICK: Rgb = [0.4, 0.17, 0.12];
const NET: Rgb = [0.22, 0.3, 0.28];
const CORK: Rgb = [0.78, 0.4, 0.1];
const POLE: Rgb = [0.3, 0.24, 0.17];
const FLAG: Rgb = [0.72, 0.12, 0.1];

const WORKS: readonly Building["kind"][] = ["ice house", "net shed", "boat shed", "harbour office", "freight depot", "machine shop", "marine supply", "substation", "port terminal shed", "cannery"];

export function worksParts(i: PartsIn, full: boolean): void {
  const { b, out } = i;
  if (!WORKS.includes(b.kind) || b.state === "ruin") return;
  const o = i.P(0, 0, 0);
  const p1 = i.P(1, 0, 0);
  const e1x = p1[0] - o[0];
  const e1z = p1[2] - o[2];
  const front = i.refs[i.frontAt] as WallRef;
  // A box at a place of the roof's frame (along, across), from y0 up `h`, of half sizes `h1` along and `h2` across.
  const bx = (s1: number, s2: number, y0: number, h1: number, h2: number, h: number, side: Rgb, top: Rgb = side): void => {
    const p = i.P(s1, s2, 0);
    out.box(p[0], p[2], y0, e1x, e1z, h1, h2, h, side, top);
  };
  const post = (s1: number, s2: number, y0: number, y1: number, r: number, c: Rgb, sides = 5): void => {
    const a = i.P(s1, s2, y0);
    const t = i.P(s1, s2, y1);
    out.prism(a, t, r, sides, c, c);
  };
  const L = i.L;
  const S = i.S;
  const H = i.H;
  const ground = i.baseY;
  switch (b.kind) {
    case "ice house": {
      // The tower: a square shaft of the shed's own wall over its roof at the landward end, a hipped cap on it; the chute leaves it near its top and runs down, a trough of galvanised iron on struts, past the shed's seaward end to a spout over the boats.
      withMat("boards", () => bx(-L * 0.55, 0, H - 0.4, 2.3, 2.3, 7, scaled(i.wall, 1.05), [0.25, 0.25, 0.25]));
      const top = H + 6.6;
      const apex = i.P(-L * 0.55, 0, top + 2.4);
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        const a = i.P(-L * 0.55 + sx * 2.5, sz * 2.5, top);
        const c = i.P(-L * 0.55 - sz * 2.5, sx * 2.5, top);
        out.poly([a, c, apex], [(sx - sz) * 0.5, 0.7, (sz + sx) * 0.5], [0.2, 0.2, 0.22], "shingle", { back: true });
      }
      const start = i.P(-L * 0.55, 0, H + 4.6);
      const end = i.P(L + 6.5, 0, H - 4.6);
      withMat("sheet", () => {
        out.prism(start, end, 0.6, 4, GALVANISED, GALVANISED);
        if (full) for (const s of [0.1, 0.4, 0.7]) {
          const sx = start[0] + (end[0] - start[0]) * s;
          const sz = start[2] + (end[2] - start[2]) * s;
          const sy = start[1] + (end[1] - start[1]) * s;
          out.prism([sx, ground + 0.5, sz], [sx, sy - 0.5, sz], 0.12, 4, POLE, POLE);
        }
      });
      break;
    }
    case "net shed": {
      // Two racks along the long side: posts with a cross-arm, a net hung from it in a curtain, and the cork floats along the arm.
      const side = S + 0.55;
      for (const s of [-0.55, 0.55]) withMat("wood", () => post(s * L, side, ground, ground + 5.2, 0.11, POLE));
      withMat("wood", () => {
        const a = i.P(-0.55 * L, side, ground + 4.7);
        const c = i.P(0.55 * L, side, ground + 4.7);
        out.prism(a, c, 0.07, 4, POLE, POLE);
      });
      const q = (s: number, y: number): Vec3 => i.P(s, side, y);
      out.poly([q(-0.55 * L, ground + 4.7), q(0.55 * L, ground + 4.7), q(0.55 * L, ground + 1.7), q(-0.55 * L, ground + 1.7)], [i.e2[0], 0, i.e2[1]], NET, "cloth", { back: true });
      if (full) {
        const n = 6;
        for (let k = 0; k <= n; k++) {
          const p = i.P(-0.55 * L + (1.1 * L * k) / n, side, ground + 4.5);
          withMat("plastic", () => out.cylinder(p[0], p[2], p[1] - 0.3, 0.25, 0.5, 6, CORK, scaled(CORK, 1.1)));
        }
      }
      break;
    }
    case "boat shed": {
      // The great doors in the shed's two end walls, a dark leaf with a lighter frame, as wide as the shed allows.
      for (const k of i.refs.keys()) {
        const w = i.refs[k] as WallRef;
        if (i.blocked[k] || w.length > 2 * S + 0.5 || w.length < 6) continue;
        wquad(out, w, w.length * 0.12, i.floorY + 0.1, w.length * 0.88, Math.min(i.wallTop - 0.4, i.floorY + 6.2), 0.07, DARK_DOOR, "ribbed");
        wquad(out, w, w.length * 0.5 - 0.1, i.floorY + 0.1, w.length * 0.5 + 0.1, Math.min(i.wallTop - 0.4, i.floorY + 6.2), 0.1, scaled(GALVANISED, 0.8), "steel");
      }
      break;
    }
    case "harbour office": {
      // A flagpole at the seaward corner with its yardarm and a flag, a signal mast with a ball at the other, and a porch of two posts over the door.
      withMat("steel", () => {
        post(L - 0.6, S - 0.6, H, H + 7.5, 0.07, [0.85, 0.85, 0.82], 6);
        const t = i.P(L - 0.6, S - 0.6, H + 6.2);
        const e = i.P(L - 0.6 - 1.4, S - 0.6, H + 6.2);
        out.prism(t, e, 0.04, 4, [0.85, 0.85, 0.82], [0.85, 0.85, 0.82]);
        const f0 = i.P(L - 0.6, S - 0.6, H + 7.4);
        const f1 = i.P(L - 0.6 - 2.2, S - 0.6, H + 7.4);
        const f2 = i.P(L - 0.6 - 2.2, S - 0.6, H + 6.2);
        const f3 = i.P(L - 0.6, S - 0.6, H + 6.2);
        out.poly([f0, f1, f2, f3], [i.e2[0], 0, i.e2[1]], FLAG, "cloth", { back: true });
        post(-L + 0.6, -S + 0.6, H, H + 9, 0.06, [0.8, 0.8, 0.76], 6);
        const ball = i.P(-L + 0.6, -S + 0.6, H + 9);
        out.cylinder(ball[0], ball[2], H + 9, 0.35, 0.5, 8, [0.12, 0.12, 0.12], [0.12, 0.12, 0.12], 0.2);
      });
      break;
    }
    case "freight depot": {
      // A raised loading dock along the front, under a canopy on posts, and roll-up doors along the wall above it.
      const w = front;
      wbox(out, w, 0, w.length, ground, ground + 1.15, 0, 3.0, CONCRETE, scaled(CONCRETE, 1.1), undefined, "concrete");
      wbox(out, w, 0, w.length, ground + 4.3, ground + 4.6, 0, 3.6, scaled(STEEL, 1.1), [0.3, 0.3, 0.3], true, "steel", true);
      for (let s = 1.5; s < w.length; s += 7) wbox(out, w, s - 0.1, s + 0.1, ground, ground + 4.3, 3.2, 3.4, STEEL, STEEL, undefined, "steel");
      for (let s = 3; s + 3.4 < w.length; s += 6.5) wquad(out, w, s, ground + 1.15, s + 3.2, ground + 3.7, 0.07, DARK_DOOR, "ribbed");
      break;
    }
    case "machine shop": {
      // Monitors on the roof (a row of raised lights with their glass band), and a chimney at the back.
      if (i.roofKind === "gable" || i.roofKind === "flat" || i.roofKind === "shed") {
        for (const s of [-0.55, -0.1, 0.35]) {
          withMat("sheet", () => bx(s * L, 0, H - 0.1, L * 0.16, S * 0.32, 1.7, scaled(i.wall, 0.95), [0.28, 0.28, 0.3]));
          const f = i.P(s * L, S * 0.32 + 0.03, H + 0.5);
          withMat("painted", () => out.box(f[0], f[2], H + 0.5, e1x, e1z, L * 0.13, 0.02, 0.8, [0.18, 0.2, 0.22], [0.18, 0.2, 0.22]));
        }
      }
      withMat("rusty", () => post(-L * 0.8, -S * 0.5, ground, H + 3.5, 0.34, [0.34, 0.2, 0.15], 8));
      break;
    }
    case "marine supply": {
      // In front: stacks of crab pots (wire cubes in threes) and a row of buoys on a rack; a board over the door says what it is (its sign is the signs' own).
      const w = front;
      for (let k = 0; k < 3; k++) {
        const s = w.length * (0.15 + 0.3 * k);
        for (let h = 0; h < 3 - (k % 2); h++) wbox(out, w, s - 0.55, s + 0.55, ground + h * 0.95, ground + h * 0.95 + 0.9, 1.0, 2.1, [0.22, 0.22, 0.2], [0.3, 0.3, 0.28], undefined, "steel");
      }
      for (let k = 0; k < 5; k++) {
        const c = [CORK, [0.85, 0.85, 0.8], [0.15, 0.35, 0.55]][k % 3] as Rgb;
        const p = wat(w, w.length * 0.82 + (k % 3) * 0.7 - 0.5, ground + 0.3 + Math.floor(k / 3) * 0.7, 1.6);
        withMat("plastic", () => out.cylinder(p[0], p[2], p[1], 0.3, 0.55, 8, c, scaled(c, 1.1)));
      }
      break;
    }
    case "substation": {
      // Three transformers on slabs in the yard in front, each with its three insulators on top and its radiators, and two gantry poles with a crossbar.
      const w = front;
      for (let k = 0; k < 3; k++) {
        const s = w.length * (0.2 + 0.3 * k);
        wbox(out, w, s - 1.5, s + 1.5, ground, ground + 0.2, 2, 6, CONCRETE, CONCRETE, undefined, "concrete");
        wbox(out, w, s - 1.0, s + 1.0, ground + 0.2, ground + 2.6, 3, 5, [0.3, 0.38, 0.3], [0.24, 0.3, 0.24], undefined, "painted");
        for (const d of [-0.6, 0, 0.6]) wbox(out, w, s + d - 0.1, s + d + 0.1, ground + 2.6, ground + 3.6, 3.8, 4.2, [0.55, 0.45, 0.35], [0.5, 0.4, 0.3], undefined, "painted");
      }
      for (const s of [w.length * 0.1, w.length * 0.9]) wbox(out, w, s - 0.15, s + 0.15, ground, ground + 7.5, 6.5, 6.8, GALVANISED, GALVANISED, undefined, "steel");
      wbox(out, w, w.length * 0.1, w.length * 0.9, ground + 7.2, ground + 7.4, 6.6, 6.7, GALVANISED, GALVANISED, undefined, "steel");
      break;
    }
    case "port terminal shed": {
      // A transit shed: a long raised ridge monitor all along the roof, the doors in the front wall (the quay's side), a canopy over them.
      if (i.roofKind === "gable") withMat("sheet", () => bx(0, 0, H - 0.1, L * 0.92, 1.5, 1.2, scaled(i.wall, 1.05), [0.3, 0.3, 0.32]));
      const w = front;
      if (full && w.length > 12) {
        for (let s = 2.5; s + 5.2 < w.length; s += 7.5) wquad(out, w, s, ground + 0.15, s + 5, ground + 4.6, 0.08, DARK_DOOR, "ribbed");
        wbox(out, w, 1, w.length - 1, ground + 5.0, ground + 5.2, 0, 2.2, scaled(STEEL, 1.1), [0.3, 0.3, 0.3], true, "steel", true);
      }
      break;
    }
    case "cannery": {
      // The fish plant's stack, and the hoist at its seaward end: a short boom that lifts the catch from a boat to the floor.
      withMat("brick", () => post(-L * 0.7, -S * 0.5, ground, H + 4.5, 0.55, BRICK, 8));
      if (b.lot === -1) {
        withMat("steel", () => {
          const a = i.P(L, 0, H - 0.5);
          const t = i.P(L + 3.6, 0, H + 1.6);
          out.prism(a, t, 0.14, 4, STEEL, STEEL);
          out.prism(t, [t[0], t[1] - 3.2, t[2]], 0.03, 4, [0.1, 0.1, 0.1], [0.1, 0.1, 0.1]);
        });
      }
      break;
    }
    default:
      break;
  }
  void hash01;
}
